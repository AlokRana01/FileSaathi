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
        <div className="flex min-h-[320px] items-center justify-center p-6">
          <Card className="max-w-md border-red-500/30 p-6 text-center space-y-4">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Something went wrong</h2>
              <p className="text-xs text-[#94A3B8]">{this.state.errorMessage}</p>
            </div>
            <Button
              onClick={() => {
                this.setState({ hasError: false, errorMessage: "" });
                window.location.href = "/";
              }}
            >
              <RotateCcw className="h-4 w-4" />
              Return to Home
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
