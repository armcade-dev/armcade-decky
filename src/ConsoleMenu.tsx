import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, Field } from "@decky/ui";
import { useState } from "react";
import * as cli from "./cli";
import { nameOf, t } from "./i18n";
import { openBios } from "./steam";

// A PS2's language lives in its BIOS and is set in the console's own menu (ux.md, "PS2 language").
export function ConsoleMenu({ system }: { system: string }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    try {
      await openBios(await cli.cliPath(), system, t("bios.shortcut", { system: nameOf("system", system) }));
    } catch (e) {
      console.error("Armcade: opening the BIOS of", system, e);
    } finally {
      setOpening(false);
    }
  };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("bios.title")}</DialogControlsSectionHeader>
      <Field label={t("bios.language")} description={t("bios.help")}>
        <DialogButton disabled={opening} onClick={open}>
          {t("bios.open")}
        </DialogButton>
      </Field>
    </DialogControlsSection>
  );
}
