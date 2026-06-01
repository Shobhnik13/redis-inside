import { Box, Text } from "ink";

import { TextInput } from "../components/TextInput";

interface ConnectionScreenProps {
  url: string;
  status: "idle" | "connecting" | "error";
  error: string | null;
  onChangeUrl: (url: string) => void;
  onSubmit: (url: string) => void;
}

export function ConnectionScreen({
  url,
  status,
  error,
  onChangeUrl,
  onSubmit,
}: ConnectionScreenProps) {
  const isConnecting = status === "connecting";

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
      flexGrow={1}
    >
      <Text bold color="cyan">
        Connect to Redis
      </Text>
      <Text dimColor>Enter your Redis connection URL, then press Enter.</Text>
      <Text dimColor>
        Examples: redis://localhost:6379/0 · rediss://redis.example.com:6379/0
      </Text>
      <Text> </Text>

      <Box>
        <Text color={isConnecting ? "yellow" : "cyan"}>URL: </Text>
        <TextInput
          value={url}
          onChange={onChangeUrl}
          onSubmit={onSubmit}
          focus={!isConnecting}
          placeholder="redis://localhost:6379/0"
        />
      </Box>

      <Text> </Text>
      {isConnecting ? <Text color="yellow">Connecting…</Text> : null}
      {error ? <Text color="red">{error}</Text> : null}
      <Text dimColor>
        Tip: include credentials in the URL or use REDIS_INSIDE_PASSWORD.
      </Text>
      <Text dimColor>Press Ctrl+C to quit.</Text>
    </Box>
  );
}
