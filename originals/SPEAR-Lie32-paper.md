# SPEAR-Lie32 — Paper technique (archive du texte transmis)

**Statut :** document fourni par l'utilisateur le 21 novembre 2026. Les preuves, mesures et affirmations de compilation sont **rapportées, non vérifiées indépendamment**. Les codes HTML et C99 annoncés n'étaient pas inclus dans le message.

## Résumé

SPEAR-Lie32 propose des approximations polynomiales float32 pour Log(q), Exp(φ), le jacobien gauche Jl(φ) et son inverse Jl⁻¹(φ), en évitant les racines carrées, divisions et branchements dans les noyaux approximés. Objectifs : SIMD, GPU et WebAssembly.

## 1. Formulation

Pour un quaternion unitaire q=(w,v), et φ=θn avec θ∈[0,π] :

- Log(q) = Φ(|w|) sgn*(w) v, Φ(x)=2 acos(x)/sqrt(1-x²).
- Exp(φ)=(cos(θ/2), [sin(θ/2)/θ] φ).
- Jl(φ)=I+A(θ)[φ]×+B(θ)[φ]×², A=(1-cos θ)/θ², B=(θ-sin θ)/θ³.
- Jl⁻¹(φ)=I−(1/2)[φ]×+D(θ)[φ]×², D=(1−(θ/2)/tan(θ/2))/θ².

Le texte d'origine signale des problèmes de précision à l'identité, de divergence SIMD et d'équilibre antipodal des contrôleurs chordaux. Les facteurs annoncés (8×–32×) ne sont pas démontrés par les seules données transmises.

## 2. Synthèse symbolique et Estrin

Poser u=1−|w|=1−cos(θ/2), et s=min(||φ||²,π²). La fonction Φ̃(u)=θ/sin(θ/2) est prolongée continûment à u=0 avec Φ̃(0)=2. Pour |w|∈[0.5,1], le lemme de Sterbenz permet une soustraction exacte de 1−|w| sous ses hypothèses flottantes usuelles.

Approximation P8(u)=2+u·[ ((c1+c2u)+(c3+c4u)u²) + ((c5+c6u)+(c7+c8u)u²)u⁴ ]. Le signe du quaternion est pris en charge par copysign(P8(u),w).

### Coefficients float32 transmis (ordre croissant)

| Opérateur | Degré | Coefficients | Erreur annoncée |
|---|---:|---|---:|
| Φ8(u) Log | 8 | 2.0, 0.666648388, 0.267221570, 0.108558923, 0.0790528208, -0.0525327735, 0.124410942, -0.0873248056, 0.0355573930 | 1.55e-7 |
| C5(s) Exp.w | 5 | 1.0, -0.125, 2.60416465e-3, -2.17005636e-5, 9.67192761e-8, -2.54405053e-10 | 1.29e-7 (norme) |
| S4(s) Exp.v | 4 | 0.5, -2.08333228e-2, 2.60407833e-4, -1.54758175e-6, 5.08821518e-9 | 1.04e-7 |
| A5(s) Jl | 5 | 0.5, -4.16666344e-2, 1.38884946e-3, -2.47844164e-5, 2.72173054e-7, -1.77325099e-9 | 1.84e-7 |
| B5(s) Jl | 5 | 0.166666672, -8.33333097e-3, 1.98410038e-4, -2.75457137e-6, 2.48226488e-8, -1.39438697e-10 | 1.42e-7 |
| D6(s) Jl⁻¹ | 6 | 8.33333358e-2, 1.38887845e-3, 3.30852599e-5, 8.17067644e-7, 2.35220021e-8, 1.69063430e-10, 3.55093802e-11 | 7.56e-8 |

## 3. Argument de Lyapunov rapporté

La commande annoncée est τ=ω×Jω+J(Reᵀ ω̇d−eω×Reᵀωd)−kR ẽR−Kω eω, avec ẽR=θ̃(θ)n et θ̃(θ)=P8(1−cos(θ/2))sin(θ/2)>0 pour θ∈(0,π].

Le potentiel proposé est V(qe,eω)=kR ∫₀^θ θ̃(α)dα +(1/2)eωᵀJeω. Sous les hypothèses de dynamique et de différentiabilité énoncées, V̇=−eωᵀKωeω≤0. La conclusion de convergence hors lieu de coupure est une **affirmation du texte d'origine**, qui nécessiterait une revue mathématique indépendante (notamment au voisinage de θ=π).

## 4. Architecture et limites

Le texte annonce que la disposition SoA améliore la vectorisation par rapport à AoS ; mesures citées : 0.51–0.76 ns/op SoA et 3.90 ns/op AoS dans certaines configurations. Domaine : quaternions proches de la norme 1 ; ||φ||≤π ; attention aux différences de comportement NaN entre WebAssembly f32.min/max et C99 fminf/fmaxf.

## Résultats de benchmarks transmis

- Log : SPEAR 0.762 ns/op ; standard 13.053 ns/op ; 17.14×.
- Exp : SPEAR 0.668 ns/op ; standard 6.445 ns/op ; 9.65×.
- Jl⁻¹ : SPEAR 0.559 ns/op ; standard 18.256 ns/op ; 32.69×.
- Configuration annoncée : clang -O3 -march=native -fno-math-errno -ffp-contract=fast -std=c99 ; 1024×50000=51.2 millions d'opérations.

**À compléter :** source C99, source HTML, module WASM, matériel et protocole de mesure, référence exacte des baselines, journal de compilation, tests de précision indépendants.
