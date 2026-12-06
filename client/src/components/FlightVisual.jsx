import { useEffect, useState } from 'react';

export default function FlightVisual() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return (
    <div className={`flight-visual ${reducedMotion ? 'motion-off' : ''}`} aria-label="An animated flight route from Visakhapatnam to Hyderabad" role="img">
      <div className="visual-glow" />
      <div className="route-map">
        <span className="route-line" />
        <span className="route-pin origin-pin"><b>VGA</b><small>Visakhapatnam</small></span>
        <span className="route-pin destination-pin"><b>HYD</b><small>Hyderabad</small></span>
        <span className="plane" aria-hidden="true">✈</span>
      </div>
      <div className="visual-card visual-card-top"><span>On-time routes</span><strong>92%</strong></div>
      <div className="visual-card visual-card-bottom"><span>Live seat availability</span><strong>Updated at search</strong></div>
    </div>
  );
}
