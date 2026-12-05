import { CommonUIModule, TextField } from "@decky/ui";
import type { TextFieldProps } from "@decky/ui";
import type { FC } from "react";

// Steam's own password field, the one its sign-in uses: hidden as typed, with an eye inside it that shows it.
// @decky/ui exports none and its TextField's bIsPassword does nothing in today's Steam, so it is found by its shape.
const SteamPasswordField = Object.values(CommonUIModule as Record<string, { render?: unknown }>).find((m) =>
  `${m?.render}`.includes("TogglePasswordVisibilityBtn"),
) as FC<TextFieldProps> | undefined;

// A field for a password. Without Steam's (a Steam that changed it), a plain one that hides what is typed.
export function PasswordField(props: TextFieldProps) {
  if (SteamPasswordField) return <SteamPasswordField {...props} />;
  return <TextField {...props} {...({ type: "password" } as object)} />;
}
