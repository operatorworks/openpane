//! Portable identity and ordering for the trusted shell's signed UI envelopes.
//! Signature verification remains in the trusted loader before native dispatch.
use crate::chat_window_records::{identifier, MAX_SAFE_INTEGER};
use serde::Serialize;
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliveryOrder {
    pub recovery_epoch: u64,
    pub delivery_generation: u64,
}
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DeliveryIdentity {
    pub installation_id: String,
    pub profile_id: String,
    pub order: DeliveryOrder,
    pub sequence: u64,
    pub shell_artifact_hash: String,
    pub experience_hash: Option<String>,
}
fn object<'a>(
    value: &'a Value,
    fields: &[&str],
) -> Result<&'a serde_json::Map<String, Value>, &'static str> {
    let value = value.as_object().ok_or("invalid-ui-state")?;
    if value.len() != fields.len() || fields.iter().any(|field| !value.contains_key(*field)) {
        return Err("invalid-ui-state");
    }
    Ok(value)
}
fn count(value: &Value) -> Result<u64, &'static str> {
    value
        .as_u64()
        .filter(|value| *value <= MAX_SAFE_INTEGER)
        .ok_or("invalid-ui-state")
}
fn hex(value: &Value, size: usize) -> Result<String, &'static str> {
    let value = value.as_str().ok_or("invalid-ui-state")?;
    if value.len() != size || !value.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("invalid-ui-state");
    }
    Ok(value.into())
}
pub fn context(value: &Value) -> Result<DeliveryIdentity, &'static str> {
    let value = object(value, &["revision", "cursor"])?;
    let revision = object(
        &value["revision"],
        &[
            "version",
            "installationId",
            "profileId",
            "recoveryEpoch",
            "sequence",
            "shellArtifactHash",
            "experienceHash",
            "contractVersions",
            "signature",
        ],
    )?;
    let cursor = object(&value["cursor"], &["position", "deliveryGeneration"])?;
    if revision["version"] != 1 {
        return Err("invalid-ui-state");
    }
    let versions = object(&revision["contractVersions"], &["core", "shell", "bridge"])?;
    if versions.values().any(|value| value != 1) {
        return Err("invalid-ui-state");
    }
    let installation_id = revision["installationId"]
        .as_str()
        .ok_or("invalid-ui-state")?;
    let profile_id = revision["profileId"].as_str().ok_or("invalid-ui-state")?;
    identifier(installation_id, 200)?;
    identifier(profile_id, 200)?;
    let shell_artifact_hash = hex(&revision["shellArtifactHash"], 64)?;
    hex(&revision["signature"], 128)?;
    count(&cursor["position"])?;
    Ok(DeliveryIdentity {
        installation_id: installation_id.into(),
        profile_id: profile_id.into(),
        order: DeliveryOrder {
            recovery_epoch: count(&revision["recoveryEpoch"])?,
            delivery_generation: count(&cursor["deliveryGeneration"])?,
        },
        sequence: count(&revision["sequence"])?,
        shell_artifact_hash,
        experience_hash: if revision["experienceHash"].is_null() {
            None
        } else {
            Some(hex(&revision["experienceHash"], 64)?)
        },
    })
}
fn envelope(value: &Value, identity: &DeliveryIdentity) -> Result<(), &'static str> {
    let value = object(value, &["identity", "requestId", "deliveryGeneration", "selectionRevision", "digest"])?;
    identifier(value["requestId"].as_str().ok_or("invalid-ui-state")?, 128)?;
    let neutral = serde_json::json!({"installationId":identity.installation_id,"profileId":identity.profile_id,
        "recoveryEpoch":identity.order.recovery_epoch,"sequence":identity.sequence,"deliveryGeneration":identity.order.delivery_generation,
        "shellArtifactHash":identity.shell_artifact_hash,"experienceHash":identity.experience_hash});
    if value["identity"] != neutral || value["deliveryGeneration"] != identity.order.delivery_generation
        || value["selectionRevision"] != identity.sequence || value["digest"] != serde_json::json!(identity.experience_hash) {
        return Err("invalid-ui-state");
    }
    Ok(())
}
pub fn snapshot(value: &Value) -> Result<DeliveryIdentity, &'static str> {
    object(
        value,
        &[
            "version",
            "context",
            "requestEpoch",
            "recoveryGeneration",
            "wakeToken",
            "selection",
            "bundle",
            "envelope",
            "fault",
            "transitions",
            "display",
        ],
    )?;
    if value["version"] != 1 {
        return Err("invalid-ui-state");
    }
    let identity = context(&value["context"])?;
    let selection = object(
        &value["selection"],
        &[
            "revision",
            "deliveryGeneration",
            "selected",
            "previousHealthy",
        ],
    )?;
    if count(&selection["revision"])? != identity.sequence
        || count(&selection["deliveryGeneration"])? != identity.order.delivery_generation
    {
        return Err("invalid-ui-state");
    }
    match &identity.experience_hash {
        None if selection["selected"] != serde_json::json!({"kind":"builtin"})
            || !value["bundle"].is_null() =>
        {
            return Err("invalid-ui-state")
        }
        Some(hash)
            if selection["selected"] != serde_json::json!({"kind":"experience","digest":hash})
                || value["bundle"]["digest"] != *hash =>
        {
            return Err("invalid-ui-state")
        }
        _ => {}
    }
    if !value["envelope"].is_null() { envelope(&value["envelope"], &identity)?; }
    let transitions = value["transitions"].as_array().ok_or("invalid-ui-state")?;
    if transitions.len() > 32 { return Err("invalid-ui-state"); }
    for transition in transitions { envelope(&transition["envelope"], &identity)?; }
    count(&value["requestEpoch"])?;
    count(&value["recoveryGeneration"])?;
    let token = object(&value["wakeToken"], &["instance", "counter"])?;
    identifier(token["instance"].as_str().ok_or("invalid-ui-state")?, 200)?;
    count(&token["counter"])?;
    Ok(identity)
}
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn signed(epoch: u64, generation: u64) -> Value {
        json!({"revision":{"version":1,"installationId":"fixture","profileId":"profile","recoveryEpoch":epoch,"sequence":0,"shellArtifactHash":"a".repeat(64),"experienceHash":null,"contractVersions":{"core":1,"shell":1,"bridge":1},"signature":"b".repeat(128)},"cursor":{"position":1,"deliveryGeneration":generation}})
    }
    #[test]
    fn epoch_precedes_generation_and_late_old_epoch_refuses_the_floor() {
        let old = context(&signed(1, 500)).unwrap();
        let reset = context(&signed(2, 1)).unwrap();
        assert!(reset.order > old.order);
        assert!(old.order < reset.order);
        assert_eq!(reset.order.max(old.order), reset.order);
    }
    #[test]
    fn unsigned_epoch_and_invalid_context_cannot_override_signed_identity() {
        let mut value = signed(2, 1);
        value["recoveryEpoch"] = json!(99);
        assert!(context(&value).is_err());
        let mut value = signed(2, 1);
        value["revision"]["recoveryEpoch"] = json!(MAX_SAFE_INTEGER + 1);
        assert!(context(&value).is_err());
        let mut value = signed(2, 1);
        value["revision"]["signature"] = json!("invalid");
        assert!(context(&value).is_err());
    }
    #[test]
    fn snapshot_requires_signed_authority_and_equal_rendering_projections() {
        let mut value = json!({"version":1,"context":signed(2,1),"requestEpoch":2,"recoveryGeneration":2,"wakeToken":{"instance":"fixture","counter":0},"selection":{"revision":0,"deliveryGeneration":1,"selected":{"kind":"builtin"},"previousHealthy":{"kind":"builtin"}},"bundle":null,"envelope":null,"fault":null,"transitions":[],"display":null});
        assert_eq!(snapshot(&value).unwrap().order.recovery_epoch, 2);
        value["selection"]["deliveryGeneration"] = json!(99);
        assert!(snapshot(&value).is_err());
        value["selection"]["deliveryGeneration"] = json!(1);
        value.as_object_mut().unwrap().remove("context");
        assert!(snapshot(&value).is_err());
    }
}
