import { Box, Text } from "ink";
import { useEffect, useMemo, useState } from "react";

import type { RedisAdapter } from "../../redis/types";
import {
  MetricsService,
  type ServerInfo,
} from "../../services/metrics.service";
import { formatBytes, formatDuration } from "../../utils/format";

interface DashboardScreenProps {
  adapter: RedisAdapter;
  isActive: boolean;
}

export function DashboardScreen({ adapter, isActive }: DashboardScreenProps) {
  const metrics = useMemo(() => new MetricsService(adapter), [adapter]);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    if (!isActive) return;

    let cancelled = false;

    async function load() {
      try {
        const next = await metrics.getServerInfo();
        if (cancelled) return;
        setServerInfo(next);
        setError(null);
        setLastUpdated(new Date());
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error ? loadError.message : String(loadError),
        );
      }
    }

    void load();
    const interval = setInterval(() => void load(), 3_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isActive, metrics]);

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
      flexGrow={1}
    >
      <Text bold color="cyan">
        Dashboard
      </Text>
      <Text dimColor>
        Live server overview from Redis INFO. Refreshes every 3s.
      </Text>
      <Text> </Text>

      {error ? <Text color="red">Error: {error}</Text> : null}
      {!serverInfo && !error ? (
        <Text color="yellow">Loading metrics…</Text>
      ) : null}

      {serverInfo ? (
        <Box flexDirection="column">
          <Metric
            label="Redis"
            value={`${serverInfo.redisVersion} (${serverInfo.redisMode})`}
          />
          <Metric label="Role" value={serverInfo.role} />
          <Metric
            label="Uptime"
            value={formatDuration(serverInfo.uptimeSeconds)}
          />
          <Metric
            label="Connected clients"
            value={String(serverInfo.connectedClients)}
          />
          <Metric
            label="Memory"
            value={`${serverInfo.usedMemoryHuman} (${formatBytes(serverInfo.usedMemoryBytes)})`}
          />
          <Metric label="Ops/sec" value={String(serverInfo.opsPerSecond)} />
          <Metric
            label="Hit rate"
            value={
              serverInfo.hitRatePercent === undefined
                ? "no lookup data"
                : `${serverInfo.hitRatePercent}%`
            }
          />
          <Metric label="Total keys" value={String(serverInfo.totalKeys)} />
          <Text> </Text>
          <Text dimColor>
            Last updated:{" "}
            {lastUpdated ? lastUpdated.toLocaleTimeString() : "never"}
          </Text>
        </Box>
      ) : null}
    </Box>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Text>
      <Text color="gray">{label.padEnd(18)}</Text>
      {value}
    </Text>
  );
}
