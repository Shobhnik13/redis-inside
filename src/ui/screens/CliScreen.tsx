import { Box, Text } from "ink";
import { useState } from "react";

import { parseRedisCommand } from "../../redis/command-parser";
import { TextInput } from "../components/TextInput";
import type { RedisAdapter } from "../../redis/types";

interface CliScreenProps {
  adapter: RedisAdapter;
  isActive: boolean;
}

interface HistoryItem {
  command: string;
  ok: boolean;
  result: string;
  durationMs: number;
}

export function CliScreen({ adapter, isActive }: CliScreenProps) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  async function submit(value: string) {
    const command = value.trim();
    setInput("");

    if (!command) return;

    if (command.toLowerCase() === "clear") {
      setHistory([]);
      return;
    }

    const startedAt = Date.now();
    setIsRunning(true);

    try {
      const parsed = parseRedisCommand(command);
      const result = await adapter.runCommand(parsed);
      appendHistory({
        command,
        ok: true,
        result: formatRedisReply(result),
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      appendHistory({
        command,
        ok: false,
        result: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startedAt,
      });
    } finally {
      setIsRunning(false);
    }
  }

  function appendHistory(item: HistoryItem) {
    setHistory((current) => [...current.slice(-8), item]);
  }

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
      flexGrow={1}
    >
      <Text bold color="cyan">
        Redis CLI
      </Text>
      <Text dimColor>
        Run raw Redis commands. Type `clear` to clear history.
      </Text>
      <Text> </Text>

      <Box flexDirection="column">
        {history.length === 0 ? <Text dimColor>No commands yet.</Text> : null}
        {history.map((item, index) => (
          <Box
            key={`${item.command}-${index}`}
            flexDirection="column"
            marginBottom={1}
          >
            <Text>
              <Text color="cyan">&gt; </Text>
              {item.command}
              <Text dimColor> {item.durationMs}ms</Text>
            </Text>
            <Text color={item.ok ? "green" : "red"}>
              {limitLines(item.result, 8)}
            </Text>
          </Box>
        ))}
      </Box>

      <Box marginTop={1}>
        <Text color={isRunning ? "yellow" : "cyan"}>
          {isRunning ? "… " : "> "}
        </Text>
        <TextInput
          value={input}
          onChange={setInput}
          onSubmit={(value) => void submit(value)}
          focus={isActive && !isRunning}
          placeholder="GET my:key"
        />
      </Box>
    </Box>
  );
}

function formatRedisReply(value: unknown, depth = 0): string {
  if (value === null) return "(nil)";
  if (value === undefined) return "undefined";

  if (value instanceof Uint8Array) {
    return new TextDecoder().decode(value);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return "(empty array)";

    return value
      .map((item, index) => {
        const prefix = `${"  ".repeat(depth)}${index + 1}) `;
        return `${prefix}${formatRedisReply(item, depth + 1)}`;
      })
      .join("\n");
  }

  if (typeof value === "object") {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

function limitLines(value: string, maxLines: number): string {
  const lines = value.split("\n");
  if (lines.length <= maxLines) return value;
  return `${lines.slice(0, maxLines).join("\n")}\n… ${lines.length - maxLines} more lines`;
}
