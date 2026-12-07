// Werte, die Vite beim Bauen einsetzt (siehe vite.config.ts).
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

// File System Access API (nur Chrome/Edge). In den Standard-Typen von
// TypeScript fehlen diese Teile noch, darum hier knapp beschrieben.
interface FileSystemHandlePermissionDescriptor {
  mode?: 'read' | 'readwrite';
}
interface FileSystemHandle {
  queryPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
  requestPermission?(d?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>;
}
type WellKnownDirectory = 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos';
interface FilePickerOptions {
  types?: { description?: string; accept: Record<string, string[]> }[];
  /** Chrome merkt sich pro id den zuletzt benutzten Ordner. */
  id?: string;
  startIn?: WellKnownDirectory | FileSystemHandle;
}
interface SaveFilePickerOptions extends FilePickerOptions {
  suggestedName?: string;
}
interface OpenFilePickerOptions extends FilePickerOptions {
  multiple?: boolean;
}
interface Window {
  showSaveFilePicker?(options?: SaveFilePickerOptions): Promise<FileSystemFileHandle>;
  showOpenFilePicker?(options?: OpenFilePickerOptions): Promise<FileSystemFileHandle[]>;
}
