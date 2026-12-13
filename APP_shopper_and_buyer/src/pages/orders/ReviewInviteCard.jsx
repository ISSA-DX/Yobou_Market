// Invite d'avis après livraison — affichée en haut de la page Commandes
// tant qu'il reste des produits livrés non évalués.
// Données : GET /api/reviewable-orders (voir server/src/routes/reviews.js).
// Le lien mène à la fiche produit, ancre #reviews (ReviewsSection porte
// déjà id="reviews"). La modale d'écriture ne s'ouvre pas automatiquement :
// l'utilisateur clique sur « Écrire un avis » sur la fiche produit.
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon';
import { useApi } from '../../useApi.jsx';
import { t as translate } from '../../i18n/core';

export default function ReviewInviteCard() {
  const { data } = useApi('/api/reviewable-orders');
  const items = (Array.isArray(data?.items) ? data.items : []).filter((it) => it?.productId);
  if (items.length === 0) return null;
  return (
    <section aria-label={translate("Produits à évaluer")} className="card p-4 mb-4 border-primary/30">
      <div className="flex items-center gap-2 font-bold text-sm">
        <Icon name="rate_review" className="text-primary text-[20px]" /> {translate("Votre commande est livrée — donnez votre avis !")} </div>
      <ul className="mt-3 space-y-2">
        {items.slice(0, 3).map((it) => (
          <li key={`${it.orderId}:${it.productId}`} className="flex items-center gap-3">
            <span className="flex-1 min-w-0 text-sm truncate">{it.productName}</span>
            <Link to={`/product/${it.productId}#reviews`} className="btn-primary px-4 py-1.5 text-sm shrink-0"> {translate("Donner mon avis")} </Link>
          </li>
        ))}
      </ul>
      {items.length > 3 && (
        <p className="mt-2 text-label-md text-on-surface-variant">+ {items.length - 3} {translate("autre(s) produit(s) à évaluer.")}</p>
      )}
    </section>
  );
}
