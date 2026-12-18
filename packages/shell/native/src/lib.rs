//! Shared native reservation, scoped windows and stable-origin storage.
pub mod chat_window_records;
pub mod chat_window_storage;
#[cfg(feature = "desktop")]
pub mod chat_windows;
pub mod ui_delivery;
