import { Link, NavLink, Outlet } from "react-router";

export function Layout() {
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          TriageLens
        </Link>
        <nav>
          <NavLink to="/" end>
            Tickets
          </NavLink>
          <NavLink to="/evals">Evals</NavLink>
        </nav>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </>
  );
}
