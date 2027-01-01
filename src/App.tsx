import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { CatalogProvider } from "./context/CatalogContext";
import { Home } from "./pages/Home";
import { ExamplesIndex } from "./pages/ExamplesIndex";
import { ExampleDetail } from "./pages/ExampleDetail";
import { VendorsIndex } from "./pages/VendorsIndex";
import { VendorDetail } from "./pages/VendorDetail";
import { CategoriesIndex } from "./pages/CategoriesIndex";
import { CategoryDetail } from "./pages/CategoryDetail";
import { AgenticIndex } from "./pages/AgenticIndex";
import { PromptsIndex } from "./pages/PromptsIndex";
import { GalleryPage } from "./pages/GalleryPage";
import { SkillsIndex } from "./pages/SkillsIndex";
import { SkillDetail } from "./pages/SkillDetail";
import { CliIndex } from "./pages/CliIndex";
import { CliDetail } from "./pages/CliDetail";
import { ComponentDetail } from "./pages/ComponentDetail";
import { GetStartedPage } from "./pages/GetStartedPage";
import { AiAssistantsPage } from "./pages/AiAssistantsPage";
import { DeployDagsterPlusPage } from "./pages/DeployDagsterPlusPage";
import { BlogIndex } from "./pages/BlogIndex";
import { BlogDetail } from "./pages/BlogDetail";
import { UnifiedSearch } from "./pages/UnifiedSearch";
import { DesignerPage } from "./pages/DesignerPage";
import { DesignerAgentsPage, DesignerAppsPage, DesignerDbtPage, DesignerPlusPage, DesignerIngestionsPage, DesignerMapPage, DesignerMigratePage, DesignerMonitorsPage } from "./pages/DesignerTopicPages";
import { DccAgentStandalonePage } from "./pages/DccAgentStandalonePage";
import { DccAgentSharedPage } from "./pages/DccAgentSharedPage";

export default function App() {
  return (
    <CatalogProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/designer" element={<DesignerPage />} />
          <Route path="/designer/ingestions" element={<DesignerIngestionsPage />} />
          <Route path="/designer/monitors" element={<DesignerMonitorsPage />} />
          <Route path="/designer/map" element={<DesignerMapPage />} />
          <Route path="/designer/agents" element={<DesignerAgentsPage />} />
          <Route path="/designer/migrate" element={<DesignerMigratePage />} />
          <Route path="/designer/dbt" element={<DesignerDbtPage />} />
          <Route path="/designer/apps" element={<DesignerAppsPage />} />
          <Route path="/designer/branding" element={<Navigate to="/designer/apps" replace />} />
          <Route path="/designer/dagster-plus" element={<DesignerPlusPage />} />
          <Route path="/get-started" element={<GetStartedPage />} />
          <Route path="/ai-assistants" element={<AiAssistantsPage />} />
          <Route path="/dagster-plus" element={<DeployDagsterPlusPage />} />
          <Route path="/blog" element={<BlogIndex />} />
          <Route path="/blog/:slug" element={<BlogDetail />} />
          <Route path="/examples" element={<ExamplesIndex />} />
          <Route path="/examples/:slug" element={<ExampleDetail />} />
          <Route path="/vendors" element={<VendorsIndex />} />
          <Route path="/vendors/:slug" element={<VendorDetail />} />
          <Route path="/categories" element={<CategoriesIndex />} />
          <Route path="/categories/:slug" element={<CategoryDetail />} />
          <Route path="/agentic" element={<AgenticIndex />} />
          <Route path="/prompts" element={<PromptsIndex />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/skills" element={<SkillsIndex />} />
          <Route path="/skills/:id" element={<SkillDetail />} />
          <Route path="/cli" element={<CliIndex />} />
          <Route path="/cli/:id" element={<CliDetail />} />
          <Route path="/c/:id" element={<ComponentDetail />} />
          <Route path="/search" element={<UnifiedSearch />} />
          <Route path="/dcc-agent" element={<DccAgentStandalonePage />} />
          <Route path="/dcc-agent/share/:id" element={<DccAgentSharedPage />} />
        </Routes>
      </Layout>
    </CatalogProvider>
  );
}
