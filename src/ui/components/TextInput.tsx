import { Text, useInput } from "ink";

interface TextInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  focus?: boolean;
  placeholder?: string;
  displayWidth?: number;
}

export function TextInput({
  value,
  onChange,
  onSubmit,
  focus = true,
  placeholder,
  displayWidth,
}: TextInputProps) {
  useInput(
    (input, key) => {
      if (!focus) return;

      if (key.return || input === "\r" || input === "\n") {
        onSubmit(value);
        return;
      }

      if (key.backspace || key.delete || input === "\u007f" || input === "\b") {
        onChange(value.slice(0, -1));
        return;
      }

      if (
        key.escape ||
        key.tab ||
        key.leftArrow ||
        key.rightArrow ||
        key.upArrow ||
        key.downArrow
      ) {
        return;
      }

      if (key.ctrl || key.meta || input.length === 0) return;

      const printableInput = stripControlCharacters(input);
      if (!printableInput) return;

      onChange(value + printableInput);
    },
    { isActive: focus },
  );

  const visibleValue = value ? clipMiddle(value, displayWidth) : "";
  const visiblePlaceholder = placeholder
    ? clipMiddle(placeholder, displayWidth)
    : "";

  return (
    <Text wrap="truncate-end">
      {visibleValue ? (
        visibleValue
      ) : visiblePlaceholder ? (
        <Text dimColor>{visiblePlaceholder}</Text>
      ) : (
        ""
      )}
      {focus ? <Text color="cyan">█</Text> : null}
    </Text>
  );
}

function stripControlCharacters(input: string): string {
  return [...input]
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return codePoint >= 32 && codePoint !== 127;
    })
    .join("");
}

function clipMiddle(value: string, width?: number): string {
  if (!width || width <= 0 || value.length <= width) return value;
  if (width <= 1) return "…";
  if (width <= 8) return `${value.slice(0, Math.max(width - 1, 0))}…`;

  const leftLength = Math.ceil((width - 1) / 2);
  const rightLength = Math.floor((width - 1) / 2);

  return `${value.slice(0, leftLength)}…${value.slice(value.length - rightLength)}`;
}
