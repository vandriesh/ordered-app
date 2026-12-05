import { Fragment } from "react"
import { Link, matchPath, useLocation } from "react-router"

type Crumb = { label: string; to?: string }

/** Where the customer is, from the URL alone: Fena shop › My orders › Order. The last crumb isn't a link. */
function crumbsFor(pathname: string): Crumb[] {
  const root: Crumb = { label: "Fena shop", to: "/" }
  if (matchPath("/orders/:id", pathname)) return [root, { label: "My orders", to: "/orders" }, { label: "Order" }]
  if (matchPath("/orders", pathname)) return [root, { label: "My orders" }]
  if (matchPath("/alerts", pathname)) return [root, { label: "Alerts" }]
  return [root]
}

export function Breadcrumbs() {
  const crumbs = crumbsFor(useLocation().pathname)
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {crumbs.map((c, i) => {
          const first = i === 0
          const last = i === crumbs.length - 1
          return (
            <Fragment key={c.label}>
              {!first && <li aria-hidden>/</li>}
              <li className={first ? "text-xl font-semibold text-foreground" : undefined}>
                {c.to && !(last && !first) ? (
                  <Link to={c.to} className={first ? undefined : "underline-offset-4 hover:text-foreground hover:underline"}>{c.label}</Link>
                ) : (
                  <span aria-current="page" className="text-foreground">{c.label}</span>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
