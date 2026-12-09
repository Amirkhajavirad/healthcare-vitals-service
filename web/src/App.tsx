import { Link, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { PatientDetailPage } from "./pages/PatientDetailPage";
import { PatientListPage } from "./pages/PatientListPage";

// The page title ("Page not found") is shown by the Layout's top bar.
function NotFound() {
  return (
    <p>
      <Link to="/">Back to the patient list</Link>
    </p>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<PatientListPage />} />
        <Route path="/patients/:patientId" element={<PatientDetailPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
