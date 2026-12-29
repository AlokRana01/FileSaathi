import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected interface error occurred.",
    };
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[320px] items-center justify-center p-6" role="alert">
          <Card className="max-w-md space-y-4 border-danger/35 p-6 text-center">
            <div
              className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-danger/15 text-rose-300"
              aria-hidden="true"
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-text-primary">
                Something went wrong
              </h2>
              <p className="text-xs text-text-muted">{this.state.errorMessage}</p>
            </div>
            <Button
              onClick={() => {
                this.setState({ hasError: false, errorMessage: "" });
                window.location.href = "/";
              }}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Return to Home
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
