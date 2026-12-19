/**
 * Recipe Box: the app shell. One h1 in the header and the page content in <main>.
 * Recipes arrive in later steps (see CLAUDE.md, "Build order").
 */
export default function App() {
  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <h1>Recipe Box</h1>
          <p className="tagline">Your recipes in one place, with each step showing the amounts it needs.</p>
        </div>
      </header>
      <main className="wrap">
        <section className="card" aria-labelledby="recipes-heading">
          <h2 id="recipes-heading">Recipes</h2>
          <p>No recipes yet.</p>
        </section>
      </main>
    </>
  )
}
