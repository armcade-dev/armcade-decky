// What the row of each system file says. Pure, so it is tested without Steam or the CLI.
import type { SystemFile } from "./cli";

export interface FileRow {
  file: SystemFile;
  optional: boolean;
  oneIsEnough: boolean; // it is missing with the rest of its set, any of which serves
}

// A file as an emulator's own list shows it. One of a set another file of which is there is asked for no more.
export const listedFile = (file: SystemFile): FileRow => ({
  file,
  optional: !(file.required && (file.missing || file.path)),
  oneIsEnough: file.missing && !!file.set,
});
