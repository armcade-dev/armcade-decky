// What the row of each system file says. Pure, so it is tested without Steam or the CLI.
import type { SystemFile } from "./cli";
import type { FilesFix } from "./fixes";

export interface FileRow {
  file: SystemFile;
  optional: boolean;
  anyOfSetWorks: boolean; // it is missing with the rest of its set, any of which serves
}

// A file as an emulator's own list shows it. One of a set another file of which is there is asked for no more.
export const listedFile = (file: SystemFile): FileRow => ({
  file,
  optional: !(file.required && (file.missing || file.path)),
  anyOfSetWorks: file.missing && !!file.set,
});

// The files a problem asks for, in its order. That they are needed and not there is the problem's word, not the list's,
// which gives what each file is, and may have looked in another build's folder. One the list lacks has no row.
export const neededFiles = (fix: FilesFix, files: readonly SystemFile[]): FileRow[] =>
  fix.keys.flatMap((key) => {
    const file = files.find((f) => f.key === key);
    const anyOfSetWorks = fix.one_of?.some((set) => set.includes(key)) ?? false;
    if (!file) return [];
    const { path, ...missing } = file;
    return [{ file: missing, optional: false, anyOfSetWorks }];
  });
