import { useEffect, useState } from 'react';

export function useWindowVisible() {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    let shown = true;
    const update = () => setVisible(shown && !document.hidden);
    const unsubscribe = window.gameManager?.onWindowVisibility?.((value) => {
      shown = value;
      update();
    });
    document.addEventListener('visibilitychange', update);
    return () => {
      unsubscribe?.();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return visible;
}
