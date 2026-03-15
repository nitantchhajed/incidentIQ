// src/App.tsx
import OperatorView from './views/OperatorView';
import InsurerView from './views/InsurerView';
import CRCView from './views/CRCView';

export default function App() {
  const path = window.location.pathname;
  if (path === '/insurer') return <InsurerView />;
  if (path === '/crc') return <CRCView />;
  return <OperatorView />;
}
