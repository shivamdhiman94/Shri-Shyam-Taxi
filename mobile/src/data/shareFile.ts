import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { AppProblem } from '../api/supabase';

// Lets the person save or send a file. The copy of the app is removed before the next one is made.
async function share(file: File, mimeType: string, UTI: string) {
  try {
    if (!(await Sharing.isAvailableAsync())) throw new AppProblem('This phone cannot share files.');
    await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: file.name });
  } finally {
    // On Android the other app may still be reading it.
    old = file;
  }
}
let old: File | null = null;
function removeOld() {
  if (old?.exists) old.delete();
  old = null;
}

export async function shareCsv(name: string, text: string): Promise<void> {
  removeOld();
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(text);
  await share(file, 'text/csv', 'public.comma-separated-values-text');
}

export async function sharePdf(name: string, page: string): Promise<void> {
  removeOld();
  const { uri } = await Print.printToFileAsync({ html: page });
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  new File(uri).move(file);
  await share(new File(Paths.cache, name), 'application/pdf', 'com.adobe.pdf');
}
