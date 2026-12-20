import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ThemeProvider } from './context/ThemeContext';
import ClientLayout from './components/layout/ClientLayout';
import CatalogLoader from './components/CatalogLoader';
import Catalog from './pages/Catalog';

const ComponentsCatalog = lazy(() => import('./pages/ComponentsCatalog'));
const NotFound = lazy(() => import('./pages/NotFound'));

function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <Router>
          <Routes>
            <Route path="/" element={<ClientLayout />}>
              <Route index element={<Catalog />} />
              <Route path="equipo/:id" element={<Catalog />} />
              <Route
                path="componentes"
                element={
                  <Suspense fallback={<CatalogLoader message="Cargando componentes..." />}>
                    <ComponentsCatalog />
                  </Suspense>
                }
              />
              <Route
                path="*"
                element={
                  <Suspense fallback={<CatalogLoader message="Cargando..." />}>
                    <NotFound variant="page" />
                  </Suspense>
                }
              />
            </Route>
          </Routes>
        </Router>
      </MotionConfig>
    </ThemeProvider>
  );
}

export default App;
