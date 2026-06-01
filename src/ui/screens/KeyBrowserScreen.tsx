import { Box, Text, useInput } from "ink";
import { useCallback, useEffect, useMemo, useState } from "react";

import { parseRedisCommand } from "../../redis/command-parser";
import type { RedisAdapter, RedisValue } from "../../redis/types";
import { KeyBrowserService } from "../../services/key-browser.service";
import {
  KeyInspectorService,
  type KeyInspection,
} from "../../services/key-inspector.service";
import { formatBytes, formatTtl, truncate } from "../../utils/format";
import { TextInput } from "../components/TextInput";
import { useTerminalSize } from "../hooks/useTerminalSize";

interface KeyBrowserScreenProps {
  adapter: RedisAdapter;
  isActive: boolean;
  onInputCaptureChange?: (capturing: boolean) => void;
}

type ActiveAction =
  | { kind: "add"; input: string }
  | { kind: "rename"; key: string; input: string }
  | { kind: "edit-string"; key: string; input: string }
  | { kind: "edit-hash"; key: string; input: string }
  | { kind: "edit-list"; key: string; input: string }
  | { kind: "edit-set"; key: string; input: string }
  | { kind: "edit-zset"; key: string; input: string };

const PAGE_SIZE = 100;
const MIN_VISIBLE_KEYS = 5;

export function KeyBrowserScreen({
  adapter,
  isActive,
  onInputCaptureChange,
}: KeyBrowserScreenProps) {
  const { columns, rows } = useTerminalSize();
  const browser = useMemo(() => new KeyBrowserService(adapter), [adapter]);
  const inspector = useMemo(() => new KeyInspectorService(adapter), [adapter]);

  const [pattern, setPattern] = useState("*");
  const [patternDraft, setPatternDraft] = useState("*");
  const [isSearching, setIsSearching] = useState(false);
  const [keys, setKeys] = useState<Array<{ name: string }>>([]);
  const [cursor, setCursor] = useState("0");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inspection, setInspection] = useState<KeyInspection | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [action, setAction] = useState<ActiveAction | null>(null);

  const selectedKey = keys[selectedIndex]?.name;
  const compact = columns < 104;
  const screenHeight = Math.max(rows - 4, 14);
  const contentHeight = Math.max(screenHeight - (action ? 11 : 6), 8);
  const visibleKeyCount = Math.max(
    MIN_VISIBLE_KEYS,
    compact ? Math.floor(contentHeight * 0.42) : contentHeight - 2,
  );
  const visibleValueCount = Math.max(
    4,
    compact ? contentHeight - visibleKeyCount - 6 : contentHeight - 7,
  );
  const listWidth = Math.max(34, Math.min(60, Math.floor(columns * 0.34)));
  const keyNameWidth = Math.max(18, compact ? columns - 10 : listWidth - 5);
  const previewWidth = Math.max(28, columns - (compact ? 10 : listWidth + 32));

  useEffect(() => {
    onInputCaptureChange?.(isActive && (isSearching || action !== null));
  }, [action, isActive, isSearching, onInputCaptureChange]);

  const loadFirstPage = useCallback(
    async (nextPattern: string) => {
      setIsLoading(true);
      setError(null);
      setNotice(null);
      setInspection(null);
      setPendingDelete(null);

      try {
        const result = await browser.scanNextPage({
          cursor: "0",
          pattern: nextPattern,
          count: PAGE_SIZE,
        });
        setKeys(result.keys);
        setCursor(result.cursor);
        setSelectedIndex(0);
      } catch (loadError) {
        setError(
          loadError instanceof Error ? loadError.message : String(loadError),
        );
      } finally {
        setIsLoading(false);
      }
    },
    [browser],
  );

  const loadMore = useCallback(async () => {
    if (isLoading) return;
    if (cursor === "0" && keys.length > 0) return;

    setIsLoading(true);
    setError(null);

    try {
      const result = await browser.scanNextPage({
        cursor,
        pattern,
        count: PAGE_SIZE,
      });

      setCursor(result.cursor);
      setKeys((current) => {
        const seen = new Set(current.map((key) => key.name));
        const next = result.keys.filter((key) => !seen.has(key.name));
        return [...current, ...next];
      });
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : String(loadError),
      );
    } finally {
      setIsLoading(false);
    }
  }, [browser, cursor, isLoading, keys.length, pattern]);

  const inspectKey = useCallback(
    async (key: string) => {
      setIsInspecting(true);
      setError(null);

      try {
        const nextInspection = await inspector.inspect(key);
        setInspection(nextInspection);
        setPendingDelete(null);
        return nextInspection;
      } catch (inspectError) {
        setError(
          inspectError instanceof Error
            ? inspectError.message
            : String(inspectError),
        );
        return null;
      } finally {
        setIsInspecting(false);
      }
    },
    [inspector],
  );

  const inspectSelected = useCallback(async () => {
    if (!selectedKey) return;
    await inspectKey(selectedKey);
  }, [inspectKey, selectedKey]);

  const refreshAfterMutation = useCallback(
    async (message: string, keyToInspect?: string) => {
      await loadFirstPage(pattern);
      setNotice(message);

      if (keyToInspect) {
        await inspectKey(keyToInspect);
      }
    },
    [inspectKey, loadFirstPage, pattern],
  );

  const deleteSelected = useCallback(async () => {
    if (!selectedKey) return;

    if (pendingDelete !== selectedKey) {
      setPendingDelete(selectedKey);
      setNotice(null);
      return;
    }

    setIsMutating(true);
    setError(null);

    try {
      await adapter.deleteKey(selectedKey);
      await refreshAfterMutation(`Deleted ${selectedKey}`);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : String(deleteError),
      );
    } finally {
      setIsMutating(false);
      setPendingDelete(null);
    }
  }, [adapter, pendingDelete, refreshAfterMutation, selectedKey]);

  const startRename = useCallback(() => {
    if (!selectedKey) return;
    setAction({ kind: "rename", key: selectedKey, input: selectedKey });
    setPendingDelete(null);
    setNotice(null);
    setError(null);
  }, [selectedKey]);

  const startAdd = useCallback(() => {
    setAction({ kind: "add", input: "string " });
    setPendingDelete(null);
    setNotice(null);
    setError(null);
  }, []);

  const startEdit = useCallback(async () => {
    if (!selectedKey) return;

    setPendingDelete(null);
    setNotice(null);
    setError(null);
    setIsInspecting(true);

    try {
      const currentValue =
        inspection?.info.key === selectedKey
          ? inspection.value
          : await adapter.getValue(selectedKey);
      const nextAction = buildEditAction(selectedKey, currentValue);

      if (!nextAction) {
        setError(`Editing ${currentValue.type} keys is not supported yet.`);
        return;
      }

      setAction(nextAction);
    } catch (editError) {
      setError(
        editError instanceof Error ? editError.message : String(editError),
      );
    } finally {
      setIsInspecting(false);
    }
  }, [adapter, inspection, selectedKey]);

  const submitAction = useCallback(
    async (rawValue: string) => {
      if (!action) return;

      setIsMutating(true);
      setError(null);

      try {
        const value = rawValue.trim();
        let keyToInspect: string | undefined;
        let message = "Saved";

        switch (action.kind) {
          case "add": {
            keyToInspect = await addFromInput(adapter, value);
            message = `Added ${keyToInspect}`;
            break;
          }
          case "rename": {
            const newKey = value;
            if (!newKey) throw new Error("New key name cannot be empty");
            if (newKey !== action.key) {
              await adapter.renameKey(action.key, newKey);
            }
            keyToInspect = newKey;
            message = `Renamed ${action.key} → ${newKey}`;
            break;
          }
          case "edit-string": {
            await adapter.setStringValue(action.key, rawValue);
            keyToInspect = action.key;
            message = `Updated ${action.key}`;
            break;
          }
          case "edit-hash": {
            const [field, ...valueParts] = parseRedisCommand(value);
            if (!field || valueParts.length === 0) {
              throw new Error("Hash edit requires: <field> <value>");
            }
            await adapter.hsetField(action.key, field, valueParts.join(" "));
            keyToInspect = action.key;
            message = `Updated hash field on ${action.key}`;
            break;
          }
          case "edit-list": {
            const [indexInput, ...valueParts] = parseRedisCommand(value);
            const index = Number.parseInt(indexInput ?? "", 10);
            if (!Number.isInteger(index) || valueParts.length === 0) {
              throw new Error("List edit requires: <index> <value>");
            }
            await adapter.lsetItem(action.key, index, valueParts.join(" "));
            keyToInspect = action.key;
            message = `Updated list item on ${action.key}`;
            break;
          }
          case "edit-set": {
            const [oldMember, ...newMemberParts] = parseRedisCommand(value);
            if (!oldMember || newMemberParts.length === 0) {
              throw new Error("Set edit requires: <old-member> <new-member>");
            }
            const newMember = newMemberParts.join(" ");
            if (oldMember !== newMember) {
              await adapter.sremMember(action.key, oldMember);
            }
            await adapter.saddMember(action.key, newMember);
            keyToInspect = action.key;
            message = `Updated set member on ${action.key}`;
            break;
          }
          case "edit-zset": {
            const [scoreInput, ...memberParts] = parseRedisCommand(value);
            const score = Number(scoreInput);
            if (!Number.isFinite(score) || memberParts.length === 0) {
              throw new Error("Sorted set edit requires: <score> <member>");
            }
            await adapter.zaddMember(action.key, score, memberParts.join(" "));
            keyToInspect = action.key;
            message = `Updated sorted set member on ${action.key}`;
            break;
          }
        }

        setAction(null);
        await refreshAfterMutation(message, keyToInspect);
      } catch (actionError) {
        setError(
          actionError instanceof Error
            ? actionError.message
            : String(actionError),
        );
      } finally {
        setIsMutating(false);
      }
    },
    [action, adapter, refreshAfterMutation],
  );

  useEffect(() => {
    if (!isActive) return;
    void loadFirstPage(pattern);
  }, [isActive, loadFirstPage, pattern]);

  useInput(
    (input, key) => {
      if (!isActive) return;

      if (action) {
        if (key.escape) setAction(null);
        return;
      }

      if (isSearching) {
        if (key.escape) {
          setIsSearching(false);
          setPatternDraft(pattern);
        }
        return;
      }

      if (key.escape) {
        setPendingDelete(null);
        setNotice(null);
        return;
      }

      if (key.upArrow) {
        setSelectedIndex((current) => Math.max(0, current - 1));
        return;
      }

      if (key.downArrow) {
        setSelectedIndex((current) => Math.min(keys.length - 1, current + 1));
        return;
      }

      if (key.return) {
        void inspectSelected();
        return;
      }

      if (input === "/") {
        setPatternDraft(pattern);
        setIsSearching(true);
        return;
      }

      if (input === "r") {
        void loadFirstPage(pattern);
        return;
      }

      if (input === "n") {
        void loadMore();
        return;
      }

      if (input === "a") {
        startAdd();
        return;
      }

      if (input === "e") {
        void startEdit();
        return;
      }

      if (input === "R") {
        startRename();
        return;
      }

      if (input === "d") {
        void deleteSelected();
      }
    },
    { isActive },
  );

  const visibleStart = Math.max(
    0,
    Math.min(
      selectedIndex - Math.floor(visibleKeyCount / 2),
      Math.max(keys.length - visibleKeyCount, 0),
    ),
  );
  const visibleKeys = keys.slice(visibleStart, visibleStart + visibleKeyCount);

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="gray"
      paddingX={1}
      flexGrow={1}
      height={screenHeight}
    >
      <Text bold color="cyan">
        Keys
      </Text>
      <Text dimColor>
        / pattern · r refresh · n next · Enter inspect · a add · e edit · R
        rename · d delete
      </Text>

      <Box marginTop={1} marginBottom={1}>
        <Text color="gray">Pattern: </Text>
        {isSearching ? (
          <TextInput
            value={patternDraft}
            onChange={setPatternDraft}
            onSubmit={(value) => {
              const nextPattern = value.trim() || "*";
              setPattern(nextPattern);
              setPatternDraft(nextPattern);
              setIsSearching(false);
            }}
            focus={isActive && isSearching}
            placeholder="user:*"
          />
        ) : (
          <Text>{pattern}</Text>
        )}
      </Box>

      {error ? (
        <Text color="red">Error: {truncate(error, columns - 8)}</Text>
      ) : null}
      {notice ? (
        <Text color="green">{truncate(notice, columns - 8)}</Text>
      ) : null}
      {pendingDelete ? (
        <Text color="yellow">
          {`Press d again to delete \`${truncate(
            pendingDelete,
            Math.max(columns - 34, 20),
          )}\`.`}
        </Text>
      ) : null}

      {action ? (
        <ActionPrompt
          action={action}
          isRunning={isMutating}
          onChange={(input) =>
            setAction((current) => (current ? { ...current, input } : current))
          }
          onCancel={() => setAction(null)}
          onSubmit={(value) => void submitAction(value)}
        />
      ) : null}

      <Box flexDirection={compact ? "column" : "row"} flexGrow={1}>
        <Box
          flexDirection="column"
          width={compact ? undefined : listWidth}
          marginRight={compact ? 0 : 1}
          marginBottom={compact ? 1 : 0}
        >
          <Text color="gray">
            Loaded {keys.length} key{keys.length === 1 ? "" : "s"} · cursor{" "}
            {cursor}
            {isLoading ? " · loading…" : ""}
            {isMutating ? " · saving…" : ""}
          </Text>

          {keys.length === 0 && !isLoading ? (
            <Text dimColor>No keys found.</Text>
          ) : null}

          {visibleKeys.map((keySummary, offset) => {
            const absoluteIndex = visibleStart + offset;
            const selected = absoluteIndex === selectedIndex;

            return (
              <Text
                key={`${keySummary.name}-${absoluteIndex}`}
                color={selected ? "black" : undefined}
                backgroundColor={selected ? "cyan" : undefined}
              >
                {selected ? "›" : " "} {truncate(keySummary.name, keyNameWidth)}
              </Text>
            );
          })}
        </Box>

        <InspectionPanel
          inspection={inspection}
          isInspecting={isInspecting}
          selectedKey={selectedKey}
          valueLimit={visibleValueCount}
          previewWidth={previewWidth}
        />
      </Box>
    </Box>
  );
}

function ActionPrompt({
  action,
  isRunning,
  onChange,
  onCancel,
  onSubmit,
}: {
  action: ActiveAction;
  isRunning: boolean;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  useInput(
    (_, key) => {
      if (key.escape) onCancel();
    },
    { isActive: true },
  );

  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor="yellow"
      paddingX={1}
      marginBottom={1}
    >
      <Text bold color="yellow">
        {actionTitle(action)}
      </Text>
      <Text dimColor>{actionHelp(action)}</Text>
      <Box>
        <Text color={isRunning ? "yellow" : "cyan"}>
          {isRunning ? "Saving: " : "Input: "}
        </Text>
        <TextInput
          value={action.input}
          onChange={onChange}
          onSubmit={onSubmit}
          focus={!isRunning}
          placeholder={actionPlaceholder(action)}
        />
      </Box>
      <Text dimColor>Enter save · Esc cancel</Text>
    </Box>
  );
}

function InspectionPanel({
  inspection,
  isInspecting,
  selectedKey,
  valueLimit,
  previewWidth,
}: {
  inspection: KeyInspection | null;
  isInspecting: boolean;
  selectedKey?: string;
  valueLimit: number;
  previewWidth: number;
}) {
  return (
    <Box flexDirection="column" flexGrow={1}>
      <Text bold>Inspector</Text>

      {isInspecting ? <Text color="yellow">Inspecting key…</Text> : null}

      {!inspection && !isInspecting ? (
        <Text dimColor>
          {selectedKey
            ? "Press Enter to inspect selected key."
            : "Select a key to inspect."}
        </Text>
      ) : null}

      {inspection ? (
        <Box flexDirection="column">
          <Text>
            <Text color="gray">Key: </Text>
            {truncate(inspection.info.key, previewWidth)}
          </Text>
          <Text>
            <Text color="gray">Type: </Text>
            {inspection.info.type}
          </Text>
          <Text>
            <Text color="gray">TTL: </Text>
            {formatTtl(inspection.info.ttlSeconds)}
          </Text>
          <Text>
            <Text color="gray">Memory: </Text>
            {formatBytes(inspection.info.memoryBytes)}
          </Text>
          {inspection.info.encoding ? (
            <Text>
              <Text color="gray">Encoding: </Text>
              {inspection.info.encoding}
            </Text>
          ) : null}
          <Text> </Text>
          <ValuePreview
            value={inspection.value}
            limit={valueLimit}
            width={previewWidth}
          />
        </Box>
      ) : null}
    </Box>
  );
}

function ValuePreview({
  value,
  limit,
  width,
}: {
  value: RedisValue;
  limit: number;
  width: number;
}) {
  switch (value.type) {
    case "string":
      return (
        <Box flexDirection="column">
          <Text color="gray">
            String · {value.length} bytes · press e to edit
          </Text>
          <Text>{truncate(value.value ?? "(nil)", width)}</Text>
        </Box>
      );
    case "hash":
      return (
        <PreviewList
          title={`Hash · ${value.length} fields · e: HSET field`}
          rows={value.fields
            .slice(0, limit)
            .map(({ field, value: fieldValue }) => ({
              left: field,
              right: fieldValue,
            }))}
          width={width}
        />
      );
    case "list":
      return (
        <PreviewList
          title={`List · ${value.length} items · e: LSET index`}
          rows={value.items.slice(0, limit).map((item, index) => ({
            left: `[${index}]`,
            right: item,
          }))}
          width={width}
        />
      );
    case "set":
      return (
        <PreviewList
          title={`Set · ${value.length} members · e: replace member`}
          rows={value.members.slice(0, limit).map((member) => ({
            left: "member",
            right: member,
          }))}
          width={width}
        />
      );
    case "zset":
      return (
        <PreviewList
          title={`Sorted set · ${value.length} members · e: ZADD score member`}
          rows={value.members.slice(0, limit).map(({ member, score }) => ({
            left: String(score),
            right: member,
          }))}
          width={width}
        />
      );
    case "stream":
      return (
        <PreviewList
          title={`Stream · ${value.length} entries`}
          rows={value.entries.slice(0, limit).map((entry) => ({
            left: entry.id,
            right: entry.fields
              .slice(0, 4)
              .map(({ field, value: fieldValue }) => `${field}=${fieldValue}`)
              .join(" "),
          }))}
          width={width}
        />
      );
    case "none":
      return <Text color="yellow">{value.message}</Text>;
    case "unsupported":
      return <Text color="yellow">{value.message}</Text>;
  }
}

function PreviewList({
  title,
  rows,
  width,
}: {
  title: string;
  rows: Array<{ left: string; right: string }>;
  width: number;
}) {
  const leftWidth = Math.max(12, Math.min(24, Math.floor(width * 0.3)));
  const rightWidth = Math.max(12, width - leftWidth - 2);

  return (
    <Box flexDirection="column">
      <Text color="gray">{truncate(title, width)}</Text>
      {rows.length === 0 ? <Text dimColor>No values to preview.</Text> : null}
      {rows.map((row, index) => (
        <Text key={`${row.left}-${index}`}>
          <Text color="cyan">
            {truncate(row.left, leftWidth).padEnd(leftWidth)}
          </Text>
          {truncate(row.right, rightWidth)}
        </Text>
      ))}
    </Box>
  );
}

async function addFromInput(
  adapter: RedisAdapter,
  input: string,
): Promise<string> {
  const [rawType, key, ...rest] = parseRedisCommand(input);
  const type = rawType?.toLowerCase();

  if (!type || !key) {
    throw new Error("Add requires: <type> <key> ...args");
  }

  switch (type) {
    case "string": {
      if (rest.length === 0)
        throw new Error("String add requires: string <key> <value>");
      await adapter.setStringValue(key, rest.join(" "));
      return key;
    }
    case "hash": {
      const [field, ...valueParts] = rest;
      if (!field || valueParts.length === 0) {
        throw new Error("Hash add requires: hash <key> <field> <value>");
      }
      await adapter.hsetField(key, field, valueParts.join(" "));
      return key;
    }
    case "list": {
      if (rest.length === 0)
        throw new Error("List add requires: list <key> <value>");
      await adapter.rpushValue(key, rest.join(" "));
      return key;
    }
    case "set": {
      if (rest.length === 0)
        throw new Error("Set add requires: set <key> <member>");
      await adapter.saddMember(key, rest.join(" "));
      return key;
    }
    case "zset": {
      const [scoreInput, ...memberParts] = rest;
      const score = Number(scoreInput);
      if (!Number.isFinite(score) || memberParts.length === 0) {
        throw new Error("Sorted set add requires: zset <key> <score> <member>");
      }
      await adapter.zaddMember(key, score, memberParts.join(" "));
      return key;
    }
    default:
      throw new Error("Supported add types: string, hash, list, set, zset");
  }
}

function buildEditAction(key: string, value: RedisValue): ActiveAction | null {
  switch (value.type) {
    case "string":
      return { kind: "edit-string", key, input: value.value ?? "" };
    case "hash": {
      const first = value.fields[0];
      return {
        kind: "edit-hash",
        key,
        input: first
          ? `${formatArg(first.field)} ${formatArg(first.value)}`
          : "",
      };
    }
    case "list": {
      const first = value.items[0];
      return {
        kind: "edit-list",
        key,
        input: first === undefined ? "0 " : `0 ${formatArg(first)}`,
      };
    }
    case "set": {
      const first = value.members[0];
      return {
        kind: "edit-set",
        key,
        input:
          first === undefined ? "" : `${formatArg(first)} ${formatArg(first)}`,
      };
    }
    case "zset": {
      const first = value.members[0];
      return {
        kind: "edit-zset",
        key,
        input:
          first === undefined
            ? "0 "
            : `${first.score} ${formatArg(first.member)}`,
      };
    }
    default:
      return null;
  }
}

function actionTitle(action: ActiveAction): string {
  switch (action.kind) {
    case "add":
      return "Add key/value";
    case "rename":
      return `Rename ${truncate(action.key, 50)}`;
    case "edit-string":
      return `Edit string ${truncate(action.key, 50)}`;
    case "edit-hash":
      return `Edit hash ${truncate(action.key, 50)}`;
    case "edit-list":
      return `Edit list ${truncate(action.key, 50)}`;
    case "edit-set":
      return `Edit set ${truncate(action.key, 50)}`;
    case "edit-zset":
      return `Edit sorted set ${truncate(action.key, 50)}`;
  }
}

function actionHelp(action: ActiveAction): string {
  switch (action.kind) {
    case "add":
      return "string <key> <value> | hash <key> <field> <value> | list <key> <value> | set <key> <member> | zset <key> <score> <member>";
    case "rename":
      return "Enter the new key name. Redis RENAME overwrites an existing destination key.";
    case "edit-string":
      return "Enter the full replacement string value.";
    case "edit-hash":
      return "Enter: <field> <value>. This runs HSET and can update or add a field.";
    case "edit-list":
      return "Enter: <index> <value>. This runs LSET for an existing list index.";
    case "edit-set":
      return "Enter: <old-member> <new-member>. This removes old member and adds new member.";
    case "edit-zset":
      return "Enter: <score> <member>. This runs ZADD and updates/adds that member.";
  }
}

function actionPlaceholder(action: ActiveAction): string {
  switch (action.kind) {
    case "add":
      return "string my:key hello";
    case "rename":
      return "new:key:name";
    case "edit-string":
      return "new value";
    case "edit-hash":
      return "field value";
    case "edit-list":
      return "0 value";
    case "edit-set":
      return "old-member new-member";
    case "edit-zset":
      return "100 member";
  }
}

function formatArg(value: string): string {
  if (!value) return '""';
  if (!/[\s"'\\]/.test(value)) return value;
  return JSON.stringify(value);
}
