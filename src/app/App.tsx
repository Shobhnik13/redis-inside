import { useApp, useInput } from "ink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ROUTES, type AppRoute } from "./routes";
import {
  configFromRedisUrl,
  configToRedisUrl,
  maskRedisUrl,
} from "../config/redis-url";
import type { RedisConnectionConfig } from "../redis/types";
import { IORedisAdapter } from "../redis/redis-adapter";
import { Layout } from "../ui/components/Layout";
import { CliScreen } from "../ui/screens/CliScreen";
import { ConnectionScreen } from "../ui/screens/ConnectionScreen";
import { DashboardScreen } from "../ui/screens/DashboardScreen";
import { KeyBrowserScreen } from "../ui/screens/KeyBrowserScreen";

interface AppProps {
  initialConfig: RedisConnectionConfig;
}

type ConnectionStatus = "idle" | "connecting" | "connected" | "error";

export function App({ initialConfig }: AppProps) {
  const { exit } = useApp();
  const adapterRef = useRef<IORedisAdapter | null>(null);
  const [adapter, setAdapter] = useState<IORedisAdapter | null>(null);
  const [config, setConfig] = useState(initialConfig);
  const [connectionUrl, setConnectionUrl] = useState(() =>
    configToRedisUrl(initialConfig),
  );
  const [route, setRoute] = useState<AppRoute>("dashboard");
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("idle");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [keyboardCapture, setKeyboardCapture] = useState(false);

  const statusText = useMemo(
    () => maskRedisUrl(connectionUrl),
    [connectionUrl],
  );

  const disconnectCurrentAdapter = useCallback(() => {
    adapterRef.current?.disconnect();
    adapterRef.current = null;
    setAdapter(null);
  }, []);

  const connect = useCallback(
    async (urlInput = connectionUrl) => {
      let nextConfig: RedisConnectionConfig;

      try {
        nextConfig = configFromRedisUrl(urlInput, initialConfig);
      } catch (error) {
        setConnectionStatus("error");
        setConnectionError(
          error instanceof Error ? error.message : String(error),
        );
        return;
      }

      disconnectCurrentAdapter();
      setConfig(nextConfig);
      setConnectionUrl(nextConfig.url ?? urlInput);
      setConnectionStatus("connecting");
      setConnectionError(null);

      const nextAdapter = new IORedisAdapter(nextConfig);
      adapterRef.current = nextAdapter;
      setAdapter(nextAdapter);

      try {
        await nextAdapter.connect();
        setConnectionStatus("connected");
      } catch (error) {
        nextAdapter.disconnect();

        if (adapterRef.current === nextAdapter) {
          adapterRef.current = null;
          setAdapter(null);
        }

        setConnectionStatus("error");
        setConnectionError(
          error instanceof Error ? error.message : String(error),
        );
      }
    },
    [connectionUrl, disconnectCurrentAdapter, initialConfig],
  );

  const goNextRoute = useCallback(() => {
    setRoute((current) => {
      const index = ROUTES.indexOf(current);
      return ROUTES[(index + 1) % ROUTES.length];
    });
  }, []);

  useEffect(() => {
    return () => {
      adapterRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    setKeyboardCapture(route === "cli");
  }, [route]);

  useInput((input, key) => {
    if (key.ctrl && input === "c") {
      exit();
      return;
    }

    if (connectionStatus !== "connected") {
      return;
    }

    if (key.tab && route === "cli") {
      goNextRoute();
      return;
    }

    if (keyboardCapture) return;

    if (key.tab) {
      goNextRoute();
      return;
    }

    if (input === "q") {
      exit();
      return;
    }

    if (input === "1") setRoute("dashboard");
    if (input === "2") setRoute("keys");
    if (input === "3") setRoute("cli");
  });

  return (
    <Layout
      activeRoute={route}
      connectionName={config.name}
      status={connectionStatus}
      statusText={statusText}
    >
      {connectionStatus === "connected" && adapter ? (
        renderRoute(route, adapter, setKeyboardCapture)
      ) : (
        <ConnectionScreen
          url={connectionUrl}
          status={
            connectionStatus === "connecting"
              ? "connecting"
              : connectionStatus === "error"
                ? "error"
                : "idle"
          }
          error={connectionError}
          onChangeUrl={setConnectionUrl}
          onSubmit={(url) => void connect(url)}
        />
      )}
    </Layout>
  );
}

function renderRoute(
  route: AppRoute,
  adapter: IORedisAdapter,
  setKeyboardCapture: (capturing: boolean) => void,
) {
  switch (route) {
    case "dashboard":
      return <DashboardScreen adapter={adapter} isActive />;
    case "keys":
      return (
        <KeyBrowserScreen
          adapter={adapter}
          isActive
          onInputCaptureChange={setKeyboardCapture}
        />
      );
    case "cli":
      return <CliScreen adapter={adapter} isActive />;
  }
}
