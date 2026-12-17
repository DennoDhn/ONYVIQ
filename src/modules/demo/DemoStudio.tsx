import { Pause, Play, RotateCcw, WifiOff, Wifi, Zap, Eraser, AlertTriangle } from 'lucide-react';
import { SCENARIOS, allPersonas, bandOf, resetDemo, startPersona, toast, useApp, type Scenario } from '../../state/store';
import { ui, useUi } from '../../state/ui';
import { navigate } from '../../app/router';
import { BUILD } from '../../app/flags';
import { engine } from '../../adapters/demo/engine';
import { globalRoomId } from '../../adapters/demo/seed';
import { Sheet } from '../../design/components/Sheet';
import { Avatar, Button, Chip, Segmented } from '../../design/components/primitives';
import { personaProfile } from '../../adapters/demo/seed';

const RATES = [1, 10, 25, 50];

export function DemoStudio() {
  const open = useUi((s) => s.studio);
  const demo = useApp((s) => s.demo);
  const personaId = useApp((s) => s.personaId);
  const custom = useApp((s) => s.custom);
  const band = useApp(bandOf);
  const close = () => ui.setStudio(false);
  const m = demo.metrics;
  const configured = Date.now() < demo.burstUntil ? 100 : (demo.rateOverride ?? SCENARIOS[demo.scenario].rate);

  return (
    <Sheet open={open} onClose={close} title="Demo Studio" subtitle="Testumgebung der Vorschau. Kein Bestandteil eines Produktivbuilds." size="lg">
      <h3 className="field-label">Persona &amp; Rolle</h3>
      <p className="hint">Ein Rollenwechsel ist eine UI-Simulation und beweist keine Sicherheit.</p>
      <ul className="studio-personas">
        {allPersonas(custom).map((p) => (
          <li key={p.id}>
            <button
              className={`studio-persona ${p.id === personaId ? 'is-on' : ''}`}
              aria-pressed={p.id === personaId}
              onClick={() => {
                if (p.id === personaId) return;
                startPersona(p.id);
                navigate('/global');
                toast(`Jetzt als ${p.nick} (${p.label})`, 'positive');
              }}
            >
              <Avatar profile={personaProfile(p)} size={30} />
              <span className="studio-persona__text">
                <strong>{p.nick}</strong>
                <small>{p.label}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <div className="divider" />
      <h3 className="field-label">Szenario im Global Chat</h3>
      <Segmented<Scenario>
        label="Szenario"
        value={demo.scenario}
        onChange={(v) => engine.setScenario(v)}
        options={(Object.keys(SCENARIOS) as Scenario[]).map((k) => ({ value: k, label: SCENARIOS[k].label }))}
      />
      <p className="hint">Personenzahl ist nicht Nachrichtenrate. „5.000 Personen“ simuliert ~12 Nachrichten/s und aktiviert 5 s Slow Mode.</p>

      <h3 className="field-label">Lasttest</h3>
      <div className="row-wrap">
        <Chip selected={demo.rateOverride === null} onClick={() => engine.setRate(null)}>
          Szenario-Rate
        </Chip>
        {RATES.map((r) => (
          <Chip key={r} selected={demo.rateOverride === r} onClick={() => engine.setRate(r)}>
            <span className="num">{r}</span>/s
          </Chip>
        ))}
        <Button size="sm" variant="secondary" icon={<Zap size={14} />} onClick={() => engine.burst(3)}>
          Burst 100/s · 3 s
        </Button>
      </div>

      <div className="metrics" role="status" aria-live="off">
        <div>
          <span className="metrics__label">Konfiguriert</span>
          <span className="metrics__value num">{configured.toLocaleString('de-DE', { maximumFractionDigits: 2 })} / s</span>
        </div>
        <div>
          <span className="metrics__label">Gemessen verarbeitet</span>
          <span className="metrics__value num">{m.processedPerSec} / s</span>
        </div>
        <div>
          <span className="metrics__label">Ø / max Batch</span>
          <span className="metrics__value num">
            {m.avgBatchMs.toFixed(2)} / {m.maxBatchMs.toFixed(1)} ms
          </span>
        </div>
        <div>
          <span className="metrics__label">DOM-Zeilen / geladen</span>
          <span className="metrics__value num">
            {m.renderedRows} / {m.totalHeld.toLocaleString('de-DE')}
          </span>
        </div>
      </div>
      <p className="hint">Lokal in diesem Browser gemessen. Keine Aussage über echte Serverkapazität oder parallele Internetverbindungen.{m.hidden ? ' Tab im Hintergrund: Simulation pausiert.' : ''}</p>

      <div className="row-wrap">
        <Button icon={demo.running ? <Pause size={15} /> : <Play size={15} />} onClick={() => engine.setRunning(!demo.running)}>
          {demo.running ? 'Simulation pausieren' : 'Simulation fortsetzen'}
        </Button>
        <Button
          variant="ghost"
          icon={<Eraser size={15} />}
          onClick={() => {
            engine.clearChannel(globalRoomId(band));
            toast('Global Chat geleert (leerer Zustand)');
          }}
        >
          Leeren Chat zeigen
        </Button>
      </div>

      <div className="divider" />
      <h3 className="field-label">Netzwerk</h3>
      <div className="row-wrap">
        <Button
          icon={demo.offline ? <Wifi size={15} /> : <WifiOff size={15} />}
          onClick={() => {
            if (demo.offline) engine.reconnect();
            else useApp.setState((s) => ({ demo: { ...s.demo, offline: true } }));
          }}
        >
          {demo.offline ? 'Wieder verbinden' : 'Offline simulieren'}
        </Button>
        <Button
          variant="ghost"
          icon={<AlertTriangle size={15} />}
          onClick={() => {
            useApp.setState((s) => ({ demo: { ...s.demo, failNext: true } }));
            toast('Die nächste gesendete Nachricht schlägt fehl.');
          }}
          disabled={demo.failNext}
        >
          Nächste Sendung fehlschlagen lassen
        </Button>
        <Button variant="ghost" onClick={() => engine.inject(globalRoomId(band), 'Wartungshinweis (Demo): Der Chat bleibt verfügbar.')}>
          Systemmeldung einspielen
        </Button>
      </div>

      <div className="divider" />
      <div className="row-wrap">
        <Button
          variant="danger"
          icon={<RotateCcw size={15} />}
          onClick={() => {
            resetDemo();
            close();
            navigate('/welcome');
          }}
        >
          Gesamte Demo zurücksetzen
        </Button>
      </div>
      <p className="hint num">
        Build {BUILD.version} · {BUILD.commit} · {BUILD.builtAt.slice(0, 16).replace('T', ' ')} UTC
      </p>
    </Sheet>
  );
}
