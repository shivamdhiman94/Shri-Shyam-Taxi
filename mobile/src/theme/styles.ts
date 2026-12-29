import { StyleSheet } from 'react-native';
import { C, F } from './colors';

export const shadow = { boxShadow: '0 2px 10px rgba(60, 40, 30, 0.08)' };

// Shared by several screens. Styles used by one screen only are in that screen's file.
export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  app: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 20 },
  card: { backgroundColor: C.card, borderRadius: 18, ...shadow },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 26,
    marginBottom: 12,
  },
  sectionTitle: { fontFamily: F.bold, fontSize: 18, color: C.text, letterSpacing: -0.3 },
  link: { fontFamily: F.semi, fontSize: 14.5, color: C.orange },
  muted: { fontFamily: F.regular, fontSize: 14, color: C.muted },
  route: { fontFamily: F.semi, fontSize: 16, color: C.text },
  routeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, paddingHorizontal: 13, height: 30 },
  pillText: { fontFamily: F.semi, fontSize: 14, color: C.white },
  round: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});
