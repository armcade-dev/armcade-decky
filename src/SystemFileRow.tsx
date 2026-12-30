import { toaster } from "@decky/api";
import { DialogButton, Field, Focusable } from "@decky/ui";
import type { ReactNode } from "react";
import * as cli from "./cli";
import type { Emulator, SystemFile } from "./cli";
import { type Actions, ActionStatus, fitted, lines, useActions } from "./common";
import { configBuildIn, namesOf } from "./emulators";
import { fileJob } from "./fixes";
import { fileHelp, nameOf, t } from "./i18n";
import { pickPath } from "./Picker";
import { type FileRow, listedFile } from "./systemFiles";

// One system file of an emulator: whether it has it, and the buttons that add it from a file or a folder. `icon`
// marks it where it is shown as something to fix; `blocked` says why it cannot be added yet;
// `focusable`, that the row itself takes the focus, for when its buttons cannot.
export function SystemFileRow(props: {
  row: FileRow;
  emulator: string;
  adapter: string;
  actions: Actions;
  icon?: ReactNode;
  blocked?: string;
  focusable?: boolean;
}) {
  const { row, emulator, adapter, actions, icon, blocked, focusable } = props;
  const { file } = row;
  const disabled = actions.busy || blocked !== undefined;
  const accepts = file.accepts ?? ["file"];
  const name = nameOf("file", file.key);
  const add = async (folder: boolean) => {
    let path: string;
    try {
      path = await pickPath(folder ? "folder" : "file");
    } catch {
      return; // closed without a choice
    }
    const result = await actions.runJob(t("system.adding_file", { name }), (job) =>
      cli.emulatorsFilesAdd(job, emulator, file.key, path),
    );
    if (result.ok) toaster.toast({ title: "Armcade", body: t("system.file_added", { name }) });
  };
  return (
    <Field
      focusable={focusable}
      icon={icon}
      label={row.optional ? t("system.optional", { name }) : name}
      description={lines([
        file.path ? t("system.file_present") : t("system.file_missing"),
        ...(blocked ? [blocked] : []),
        ...(row.anyOfSetWorks ? [t("system.one_of_set")] : []),
        ...(file.systems ? [t("system.only_for", { systems: file.systems.map((s) => nameOf("system", s)) })] : []),
        fileHelp(adapter, file.key, file.help),
      ])}
      childrenContainerWidth="max"
      inlineWrap={accepts.length > 1 ? "shift-children-below" : "keep-inline"} // one button fits beside the text
    >
      <Focusable style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
        {accepts.includes("file") && (
          <DialogButton style={fitted} disabled={disabled} onClick={() => add(false)}>
            {t(accepts.length > 1 ? "system.add_file" : file.path ? "system.replace" : "system.add")}
          </DialogButton>
        )}
        {accepts.includes("dir") && (
          <DialogButton style={fitted} disabled={disabled} onClick={() => add(true)}>
            {t(accepts.length > 1 ? "system.add_folder" : file.path ? "system.replace" : "system.add")}
          </DialogButton>
        )}
      </Focusable>
    </Field>
  );
}

interface ListedFileProps {
  file: SystemFile;
  build: Emulator; // the one it is added through
  busy: boolean;
  emulators: Emulator[];
}

// A system file of the emulator's list. Adding it is the same job on every page that asks for it.
export function ListedFile({ file, build, busy, emulators }: ListedFileProps) {
  const actions = useActions(fileJob(build.id, file.key, configBuildIn(emulators)));
  return (
    <>
      <SystemFileRow
        row={listedFile(file)}
        emulator={build.id}
        adapter={build.adapter}
        actions={{ ...actions, busy: busy || actions.busy }}
      />
      <ActionStatus actions={actions} names={namesOf(emulators)} />
    </>
  );
}
