import { StyleSheet } from 'react-native';
import { C, F } from './colors';

export const shadow = { boxShadow: '0 12px 30px rgba(0, 0, 0, 0.45)' };
// The space between the edge of the phone and what is on the screen.
export const EDGE = 20;

// Shared by several screens. Styles used by one screen only are in that screen's file.
export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  app: { flex: 1 },
  content: { paddingHorizontal: EDGE, paddingBottom: 28 },
  card: { backgroundColor: C.surface, borderRadius: 24 },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 12,
  },
  // The large words at the top of a screen.
  headline: { fontFamily: F.bold, fontSize: 31, lineHeight: 38, letterSpacing: -1.1, color: C.text },
  sectionTitle: { fontFamily: F.semi, fontSize: 18, color: C.text, letterSpacing: -0.4 },
  link: { fontFamily: F.semi, fontSize: 14, color: C.gold },
  muted: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 20, color: C.muted },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 14, height: 30 },
  pillText: { fontFamily: F.semi, fontSize: 13.5, color: C.ink },
  round: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
