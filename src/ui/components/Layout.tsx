import { Box, Text } from "ink";
import type { ReactNode } from "react";

import { ROUTE_LABELS, ROUTES, type AppRoute } from "../../app/routes";
import { truncate } from "../../utils/format";
import { useTerminalSize } from "../hooks/useTerminalSize";

interface LayoutProps {
  activeRoute: AppRoute;
  connectionName: string;
  status: "idle" | "connecting" | "connected" | "error";
  statusText: string;
  children: ReactNode;
}

export function Layout({
  activeRoute,
  connectionName,
  status,
  statusText,
  children,
}: LayoutProps) {
  const { columns, rows } = useTerminalSize();
  const sidebarWidth = columns < 86 ? 16 : columns < 120 ? 20 : 24;
  const bodyHeight = Math.max(rows - 3, 12);
  const statusMaxLength = Math.max(columns - connectionName.length - 34, 18);

  return (
    <Box flexDirection="column" width={columns} height={rows}>
      <Box borderStyle="round" borderColor="cyan" paddingX={1} height={3}>
        <Text bold color="cyan">
          redis-inside
        </Text>
        <Text dimColor> · {connectionName}</Text>
        <Text dimColor> · {truncate(statusText, statusMaxLength)}</Text>
        <Text color={statusColor(status)}> · {status}</Text>
      </Box>

      <Box height={bodyHeight} flexGrow={1}>
        <Box
          flexDirection="column"
          width={sidebarWidth}
          height={bodyHeight}
          borderStyle="round"
          borderColor="gray"
          paddingX={1}
          marginRight={1}
        >
          <Text bold>{columns < 86 ? "Nav" : "Navigation"}</Text>
          {ROUTES.map((route, index) => (
            <Text
              key={route}
              color={route === activeRoute ? "cyan" : undefined}
              inverse={route === activeRoute}
            >
              {index + 1}.{" "}
              {columns < 86
                ? ROUTE_LABELS[route].slice(0, 10)
                : ROUTE_LABELS[route]}
            </Text>
          ))}
          <Text> </Text>
          <Text dimColor>Tab next</Text>
          <Text dimColor>q quit</Text>
          <Text dimColor>^C quit</Text>
        </Box>

        <Box flexDirection="column" flexGrow={1} height={bodyHeight}>
          {children}
        </Box>
      </Box>
    </Box>
  );
}

function statusColor(status: LayoutProps["status"]): string {
  switch (status) {
    case "connected":
      return "green";
    case "connecting":
      return "yellow";
    case "idle":
      return "gray";
    case "error":
      return "red";
  }
}
