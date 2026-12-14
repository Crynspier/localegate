import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : String(error ?? "Unknown error");
    return { hasError: true, errorMessage: message };
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="app-shell" style={{ paddingTop: "1.5rem" }}>
          <div className="panel" role="alert" style={{ borderColor: "var(--danger-border)" }}>
            <div className="panel-header">
              <h2>Dashboard Render Error</h2>
            </div>
            <div className="panel-body">
              <p className="mono">{this.state.errorMessage}</p>
              <button
                type="button"
                className="btn-primary"
                onClick={() =>
                  this.setState({ hasError: false, errorMessage: "" })
                }
              >
                Reset View
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
