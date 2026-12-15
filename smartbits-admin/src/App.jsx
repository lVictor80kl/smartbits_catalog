import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import AdminLayout from './components/layout/AdminLayout';
import Login from './pages/Login';
import Dashboard from './pages/admin/Dashboard';
import NewLaptop from './pages/admin/NewLaptop';
import EditLaptop from './pages/admin/EditLaptop';
import DeliveryNote from './pages/admin/DeliveryNote';
import ComponentsDashboard from './pages/admin/ComponentsDashboard';
import NewComponent from './pages/admin/NewComponent';
import EditComponent from './pages/admin/EditComponent';
import ComponentDeliveryNote from './pages/admin/ComponentDeliveryNote';
import ServiceDeliveryNote from './pages/admin/ServiceDeliveryNote';
import FinanzasDashboard from './pages/admin/finanzas/FinanzasDashboard';
import TrackingsDashboard from './pages/admin/trackings/TrackingsDashboard';
import ComprasEbay from './pages/admin/ebay/ComprasEbay';
import SubastasEbay from './pages/admin/ebay/SubastasEbay';

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Routes>
          {/* Login Público */}
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Login />} />

          {/* Rutas de Administrador Protegidas */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="new" element={<NewLaptop />} />
            <Route path="edit/:id" element={<EditLaptop />} />
            <Route path="delivery/:id" element={<DeliveryNote />} />
            <Route path="components" element={<ComponentsDashboard />} />
            <Route path="components/new" element={<NewComponent />} />
            <Route path="components/edit/:id" element={<EditComponent />} />
            <Route path="components/delivery/:id" element={<ComponentDeliveryNote />} />
            <Route path="service" element={<ServiceDeliveryNote />} />
            <Route path="trackings" element={<Navigate to="/admin/compras-ebay" replace />} />
            <Route path="compras-ebay" element={<ComprasEbay />} />
            <Route path="subastas" element={<SubastasEbay />} />
            <Route path="finanzas/*" element={<FinanzasDashboard />} />
          </Route>
        </Routes>
      </Router>
    </AuthProvider>
  </ThemeProvider>
);
}

export default App;
