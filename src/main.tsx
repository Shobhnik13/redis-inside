#!/usr/bin/env node
import { render } from "ink";
import React from "react";

import { App } from "./app/App";
import { getUsage, parseCliArgs } from "./config/args";

const ENTER_ALT_SCREEN = "\x1b[?1049h\x1b[2J\x1b[H\x1b[?25l";
const EXIT_ALT_SCREEN = "\x1b[?25h\x1b[?1049l";
let terminalPrepared = false;

function prepareTerminal() {
  if (!process.stdout.isTTY || !process.stdin.isTTY || terminalPrepared) return;
  process.stdout.write(ENTER_ALT_SCREEN);
  terminalPrepared = true;
}

function restoreTerminal() {
  if (!terminalPrepared) return;
  process.stdout.write(EXIT_ALT_SCREEN);
  terminalPrepared = false;
}

try {
  const { config, showHelp } = parseCliArgs(process.argv.slice(2));

  if (showHelp) {
    process.stdout.write(getUsage());
    process.exit(0);
  }

  prepareTerminal();

  const instance = render(<App initialConfig={config} />, {
    exitOnCtrlC: false,
  });

  void instance.waitUntilExit().finally(() => {
    restoreTerminal();
  });

  process.once("SIGINT", () => {
    instance.unmount();
    restoreTerminal();
    process.exit(0);
  });

  process.once("SIGTERM", () => {
    instance.unmount();
    restoreTerminal();
    process.exit(0);
  });

  process.once("exit", restoreTerminal);
} catch (error) {
  restoreTerminal();
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n\n`,
  );
  process.stderr.write(getUsage());
  process.exit(1);
}
