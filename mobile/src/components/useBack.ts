import { useEffect } from 'react';
import { BackHandler } from 'react-native';

// Android's back button does the same as the arrow on the screen.
export function useBack(onBack: () => void) {
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  });
}
