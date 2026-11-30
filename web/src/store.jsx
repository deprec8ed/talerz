import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);

export function DataProvider({ children, session }) {
  const [people, setPeople] = useState([]);
  const [products, setProducts] = useState([]);
  const [dishes, setDishes] = useState([]);
  const [openBatches, setOpenBatches] = useState([]);
  const [toast, setToast] = useState(null);

  const reloadPeople = useCallback(() => api.get('/people').then(setPeople), []);
  const reloadProducts = useCallback(() => api.get('/products').then(setProducts), []);
  const reloadDishes = useCallback(() => api.get('/dishes').then(setDishes), []);
  const reloadBatches = useCallback(() => api.get('/batches?open=1').then(setOpenBatches), []);

  useEffect(() => {
    reloadPeople();
    reloadProducts();
    reloadDishes();
    reloadBatches();
  }, [reloadPeople, reloadProducts, reloadDishes, reloadBatches]);

  const notify = useCallback((text, kind = 'ok') => {
    setToast({ text, kind, id: Date.now() });
    setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), 2600);
  }, []);

  const value = {
    session,
    people,
    products,
    dishes,
    openBatches,
    reloadPeople,
    reloadProducts,
    reloadDishes,
    reloadBatches,
    notify,
    toast,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useData = () => useContext(Ctx);
