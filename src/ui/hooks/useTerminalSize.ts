import { useEffect, useState } from "react";

type ResizableStdout = typeof process.stdout & {
  columns?: number;
  rows?: number;
  on?: (event: "resize", listener: () => void) => unknown;
  off?: (event: "resize", listener: () => void) => unknown;
};

export interface TerminalSize {
  columns: number;
  rows: number;
}

export function useTerminalSize(): TerminalSize {
  const [size, setSize] = useState(getTerminalSize);

  useEffect(() => {
    const stdout = process.stdout as ResizableStdout;

    function updateSize() {
      setSize(getTerminalSize());
    }

    stdout.on?.("resize", updateSize);

    return () => {
      stdout.off?.("resize", updateSize);
    };
  }, []);

  return size;
}

function getTerminalSize(): TerminalSize {
  const stdout = process.stdout as ResizableStdout;

  const rawColumns = stdout.columns ?? 100;
  const rawRows = stdout.rows ?? 32;

  return {
    // Leave one row/column free so full-screen redraws do not wrap onto the
    // terminal's scroll line. That wrap is a common cause of black flicker.
    columns: Math.max(rawColumns - 1, 40),
    rows: Math.max(rawRows - 1, 16),
  };
}
