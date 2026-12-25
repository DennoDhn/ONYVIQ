import { Component, type ReactNode } from 'react';
import { Button, EmptyState } from '../design/components/primitives';
import { navigate } from './history';

/** A fault in one screen shows a way out instead of an empty page. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; screen?: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.error(error);
    window.dispatchEvent(new CustomEvent('onyviq:fault', { detail: error }));
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="screen screen--center" role="alert">
        <EmptyState
          title="Das hat nicht geklappt"
          action={
            <div className="row-wrap">
              {this.props.screen && <Button onClick={() => (navigate('/global'), this.setState({ failed: false }))}>Zum Global Chat</Button>}
              <Button variant="primary" onClick={() => location.reload()}>
                Neu laden
              </Button>
            </div>
          }
        >
          Diese Ansicht konnte nicht angezeigt werden. Deine Nachrichten sind davon nicht betroffen.
        </EmptyState>
      </div>
    );
  }
}
