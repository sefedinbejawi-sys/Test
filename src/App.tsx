import { useEffect, useState } from 'react';
import type { Lang } from './types';
import { CustomerFlow } from './components/CustomerFlow';
import { StaffPortal } from './components/StaffPortal';

export default function App() {
  const [lang, setLang] = useState<Lang>('ar');
  const [route, setRoute] = useState<'customer' | 'staff'>(() =>
    window.location.pathname.startsWith('/staff') ? 'staff' : 'customer'
  );

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname.startsWith('/staff') ? 'staff' : 'customer');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (next: 'customer' | 'staff') => {
    const targetPath = next === 'staff' ? '/staff' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath + (next === 'customer' ? window.location.search : ''));
    }
    setRoute(next);
  };

  const toggleLang = () => setLang((prev) => (prev === 'ar' ? 'fr' : 'ar'));

  if (route === 'staff') {
    return (
      <StaffPortal
        lang={lang}
        onToggleLang={toggleLang}
        onBackToGuest={() => navigate('customer')}
      />
    );
  }

  return (
    <CustomerFlow
      lang={lang}
      onToggleLang={toggleLang}
      onOpenStaff={() => navigate('staff')}
    />
  );
}
