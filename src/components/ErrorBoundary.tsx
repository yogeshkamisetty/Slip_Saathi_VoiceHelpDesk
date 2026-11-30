import { Component, type ErrorInfo, type ReactNode } from "react";
import { Icon } from "./Icon";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Never log customer input; display calm recovery UI instead.
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#FFFBF5] px-6 py-12 text-center text-[#111827]">
        <div className="flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]">
          <Icon name="warning" size={44} />
        </div>
        <h1 className="mt-6 max-w-2xl text-[36px] font-bold leading-snug md:text-[48px]">
          Something interrupted this screen
        </h1>
        <p className="mt-4 max-w-xl text-[22px] text-[#4B5563]">
          Your bank details were cleared for safety. Tap the button below to begin again.
        </p>
        <button
          type="button"
          onClick={() => {
            this.setState({ hasError: false });
            window.location.href = "/";
          }}
          className="kiosk-focus-on-primary mt-8 flex min-h-[72px] items-center gap-3 rounded-[20px] border-2 border-[#0B3D91] bg-[#0B3D91] px-8 py-4 text-[22px] font-bold text-white hover:bg-[#082f70]"
        >
          <Icon name="repeat" size={28} />
          <span>Start again</span>
        </button>
      </main>
    );
  }
}
