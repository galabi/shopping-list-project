import { DEPARTMENTS } from "../shared/departments.ts";

/** Placeholder that proves the project runs. Step 2 replaces it with the approved design. */
export function App() {
  return (
    <main>
      <h1>Shopping list</h1>
      <ol>
        {DEPARTMENTS.map((department) => (
          <li key={department}>{department}</li>
        ))}
      </ol>
    </main>
  );
}
