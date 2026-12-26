import { BUILD } from './build';
import { useInstall } from './pwa';

/** The version that really runs on this device, not the one the server would send. */
export function AppVersion() {
  const { updateReady, installed } = useInstall();
  return (
    <p className="app-version num">
      Version {BUILD.version} · {BUILD.commit} · {installed ? 'App' : 'Browser'}
      {updateReady && ' · neuere verfügbar'}
    </p>
  );
}
