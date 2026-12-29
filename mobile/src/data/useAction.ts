import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { CodeNeeded, Refused } from '../api/action';

// In the admin panel, this asks for a code. Elsewhere there is nothing to ask for.
export type AskForCode = {
  // Asks for a new code, then does the work again.
  again: (work: () => void) => void;
  // The server does not see an admin any more. The panel then starts from the beginning.
  refused: () => void;
};
export const CodeContext = createContext<AskForCode | null>(null);

// Runs one change at a time: a second tap does nothing while the first one is on its way.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const waiting = useRef(false);
  const open = useRef(true);
  const codes = useContext(CodeContext);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  // "after" runs only when it worked and the screen is still open.
  const run = async <T>(title: string, work: () => Promise<T>, after?: (result: T) => void): Promise<void> => {
    if (waiting.current) return;
    waiting.current = true;
    setBusy(true);
    try {
      const result = await work();
      waiting.current = false;
      if (open.current) after?.(result);
    } catch (error) {
      waiting.current = false;
      if (!open.current) return;
      if (error instanceof CodeNeeded && codes) codes.again(() => void run(title, work, after));
      else {
        Alert.alert(title, (error as Error).message);
        if (error instanceof Refused) codes?.refused();
      }
    } finally {
      if (open.current) setBusy(waiting.current);
    }
  };
  return { busy, run };
}

// Asks before something that cannot be taken back.
export function confirm(title: string, text: string, button: string, work: () => void) {
  Alert.alert(title, text, [
    { text: 'Not now', style: 'cancel' },
    { text: button, style: 'destructive', onPress: work },
  ]);
}
