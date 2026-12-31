import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group.js";

import { Monitor, Moon, Sun } from "lucide-react";

import type { Theme } from "../../shared/theme.js";
import type { Messages } from "../messages.js";

const options = [
  { value: "dark", label: "themeDark", Icon: Moon },
  { value: "light", label: "themeLight", Icon: Sun },
  { value: "system", label: "themeSystem", Icon: Monitor },
] as const;

interface ThemeControlProps {
  messages: Messages;
  theme: Theme;
  disabled: boolean;
  onThemeChange: (theme: Theme) => void;
}

export function ThemeControl({
  messages,
  theme,
  disabled,
  onThemeChange,
}: ThemeControlProps) {
  return (
    <ToggleGroup
      type="single"
      value={theme}
      disabled={disabled}
      onValueChange={(value) => {
        const option = options.find((item) => item.value === value);
        if (option) onThemeChange(option.value);
      }}
      aria-label={messages.themeGroup}
      className="border border-border bg-muted p-1 text-muted-foreground"
    >
      {options.map(({ value, label, Icon }) => (
        <ToggleGroupItem key={value} value={value} aria-label={messages[label]}>
          <Icon aria-hidden="true" size={14} strokeWidth={1.75} />
          {messages[label]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
