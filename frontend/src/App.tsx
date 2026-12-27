import { useState, useEffect } from "react";
import { Home } from "./pages/Home";
import { Results } from "./pages/Results";

function readLocation() {
  return window.location.pathname + window.location.search;
}

function App() {
  const [currentUrl, setCurrentUrl] = useState(readLocation);

  useEffect(() => {
    if (window.location.pathname.includes('meta-glass')) {
      window.location.replace(window.location.origin + '/meta-glass/');
      return;
    }

    // Restore deep links from GitHub Pages 404 redirects
    const redirectPath = sessionStorage.getItem("ghpages_redirect_path");
    const redirectSearch = sessionStorage.getItem("ghpages_redirect_search");
    if (redirectPath) {
      sessionStorage.removeItem("ghpages_redirect_path");
      sessionStorage.removeItem("ghpages_redirect_search");
      
      const fullUrl = redirectPath + (redirectSearch || "");
      window.history.replaceState({}, "", fullUrl);
      setCurrentUrl(readLocation());
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentUrl(readLocation());
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const handleNavigate = (newUrl: string) => {
    window.history.pushState({}, "", newUrl);
    setCurrentUrl(readLocation());
  };

  // Render Results if pathname ends with "/results", else Home
  const queryIndex = currentUrl.indexOf("?");
  const currentPath = queryIndex < 0 ? currentUrl : currentUrl.slice(0, queryIndex);
  const search = queryIndex < 0 ? "" : currentUrl.slice(queryIndex + 1);
  const isResultsPage = currentPath.endsWith("/results") || currentPath.endsWith("/results/");

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans transition-colors duration-300">
      {isResultsPage ? (
        <Results search={search} onNavigate={handleNavigate} />
      ) : (
        <Home onNavigate={handleNavigate} />
      )}
    </div>
  );
}

export default App;
