import { record } from '@openpane/core/decode';
import { UiServiceError } from '@openpane/react/application/ui-connection';
export async function requestLocalUi(request: unknown, signal: AbortSignal): Promise<unknown> {
  const response = await fetch('/api/ui/v1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal });
  let payload: unknown;
  try { payload = await response.json(); }
  catch (error) { if (signal.aborted) throw error; if (!response.ok) throw new UiServiceError('unavailable', 'UI service unavailable'); throw error; }
  let input: Record<string, unknown>;
  try { input = record(payload); }
  catch (error) { if (!response.ok) throw new UiServiceError('unavailable', 'UI service unavailable'); throw error; }
  if (!response.ok || input.ok !== true) throw new UiServiceError(typeof input.code === 'string' ? input.code : 'unavailable', typeof input.error === 'string' ? input.error : 'UI service unavailable');
  record(input, ['ok', 'value']); return input.value;
}
