/**
 * How to add the app to a home screen, folded away until asked for. On iPhone the Home
 * Screen app keeps its own storage, apart from Safari, so it has to be connected again.
 */
export function InstallHelp() {
  return (
    <details className="install-help">
      <summary>Add to your home screen</summary>
      <ul>
        <li>iPhone: in Safari, tap Share, then Add to Home Screen.</li>
        <li>Android or a computer: in the browser's menu, choose Install (on some phones, Add to Home screen).</li>
      </ul>
      <p>
        On iPhone, the Home Screen app keeps its own copy of your recipes, apart from Safari. After adding it, open
        Sync in the Home Screen app and use “Or paste a link from your other device”.
      </p>
    </details>
  )
}
