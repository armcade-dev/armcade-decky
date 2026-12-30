// What the row of each system file says. Pure, so it is tested without Steam or the CLI.
import type { SystemFile } from "./cli";
import type { FilesFix } from "./fixes";

export interface FileRow {
  file: SystemFile;
  optional: boolean;
  anyOfSetWorks: boolean; // it is missing with the rest of its set, any of which serves
}

// A file as an emulator's own list shows it. One of a set another file of which is there is asked for no more. One
// for some of a core's platforms is not called optional: asked with no platform, the list cannot tell whether theirs
// need it.
export const listedFile = (file: SystemFile): FileRow => ({
  file,
  optional: !file.systems && !(file.required && (file.missing || file.path)),
  anyOfSetWorks: file.missing && !!file.set,
});

// Whether a console's own menu can be opened: the PS2's, where its language is set, once what runs it has all it needs
// to boot its BIOS. files: that emulator's; undefined when it is not installed
// or they cannot be read.
export const hasConsoleMenu = (system: string, files: readonly SystemFile[] | undefined): boolean =>
  system === "ps2" && !!files && files.every((f) => !f.missing);

// How many files the emulator would use, though it runs without them, have not been added.
export const optionalNotAdded = (files: readonly SystemFile[]): number =>
  files.filter((f) => !f.required && !f.path).length;

// How many there were for a build and its core, for one system's games.
export interface OptionalCount {
  emulator?: string;
  core?: string;
  system: string;
  count: number;
}

// The count for this system, build and core: none while the last one made is another's.
export const optionalFor = (
  counted: OptionalCount | undefined,
  system: string,
  emulator?: string,
  core?: string,
): number => (counted?.system === system && counted.emulator === emulator && counted.core === core ? counted.count : 0);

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
