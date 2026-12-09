import { lazy, Suspense } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { LoadingState } from "./components/States";
import { PatientListPage } from "./pages/PatientListPage";

// The patient page (with the chart library) is loaded only when it is opened, so the
// patient list does not have to download the charts first.
const PatientDetailPage = lazy(() =>
  import("./pages/PatientDetailPage").then((module) => ({ default: module.PatientDetailPage })),
);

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
        <Route
          path="/patients/:patientId"
          element={
            <Suspense fallback={<LoadingState label="patient page" shape="charts" />}>
              <PatientDetailPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
