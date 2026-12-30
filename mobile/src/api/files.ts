import * as ImagePicker from 'expo-image-picker';
import { newId } from './action';
import { AppProblem, NO_CONNECTION, server } from './supabase';

export type Picture = { uri: string; type: string };

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// The storage on the server checks type and size again.
const MAX_BYTES = {
  'chat-images': 5 * 1024 * 1024,
  'driver-photos': 3 * 1024 * 1024,
  'driver-papers': 5 * 1024 * 1024,
};
export type Folder = keyof typeof MAX_BYTES;

// Lets the person choose one picture. The phone shows only the chosen one to the app.
export async function choosePicture(square = false): Promise<Picture | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    // Makes the picture smaller, and leaves the place where it was taken out.
    quality: 0.6,
    exif: false,
    allowsEditing: square,
    ...(square ? { aspect: [1, 1] as [number, number] } : {}),
  });
  if (result.canceled) return null;
  const [picture] = result.assets;
  const type = picture.mimeType === 'image/jpg' ? 'image/jpeg' : (picture.mimeType ?? 'image/jpeg');
  if (!TYPES[type]) throw new AppProblem('Please choose a JPG, PNG or WebP picture.');
  return { uri: picture.uri, type };
}

// Answers where the picture lies now. "place" is the folder in it that belongs to this chat or driver.
export async function uploadPicture(folder: Folder, place: string, picture: Picture): Promise<string> {
  const bytes = await (await fetch(picture.uri)).arrayBuffer();
  if (bytes.byteLength > MAX_BYTES[folder]) {
    throw new AppProblem(`Please choose a picture of at most ${MAX_BYTES[folder] / 1024 / 1024} MB.`);
  }
  const path = `${place}/${newId()}.${TYPES[picture.type]}`;
  const { error } = await server().storage.from(folder).upload(path, bytes, { contentType: picture.type });
  if (error) throw new AppProblem(/fetch|network/i.test(error.message) ? NO_CONNECTION : 'The picture was not sent.');
  return path;
}

// The pictures are private. This makes an address that works for one hour.
const known = new Map<string, { url: string; until: number }>();
export async function pictureAddress(folder: Folder, path: string): Promise<string | null> {
  const key = `${folder}/${path}`;
  const saved = known.get(key);
  if (saved && saved.until > Date.now()) return saved.url;
  const { data } = await server().storage.from(folder).createSignedUrl(path, 3600);
  if (!data) return null;
  known.set(key, { url: data.signedUrl, until: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}
export const forgetPictures = () => known.clear();
