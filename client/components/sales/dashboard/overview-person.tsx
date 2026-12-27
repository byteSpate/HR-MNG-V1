"use client"

import { createContext, useContext, useState, type ReactNode } from "react"

const Context = createContext<{ person: string; choose: (employeeId: string) => void }>({ person: "all", choose: () => {} })

/**
 * Whose figures the Overview pages show: "all", or one employee's id. It lives
 * above the pages, so the choice stays when you go from one to another.
 */
export function OverviewPersonProvider({ children }: { children: ReactNode }) {
  const [person, choose] = useState("all")
  return <Context.Provider value={{ person, choose }}>{children}</Context.Provider>
}

export const useOverviewPerson = () => useContext(Context)
