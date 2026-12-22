# 🧣 BlanketRun
### From donated warmth to delivered warmth.

**An AWS-powered winter-relief coordination platform connecting donors, shelters, and volunteers — with inventory integrity, accountable delivery workflows, and public transparency.**

[🌐 Live website](https://main.d1zmzgnxh8byn1.amplifyapp.com) · [🎥 Demo video](https://youtu.be/lRw7775fDSs?si=DyMwlsJtf8JNZI9h) · [💻 GitHub repository](https://github.com/Narayan-sudo/blanket-run)

---

## The mission

A blanket donation drive is not complete when a blanket is collected. It is complete when that blanket reaches someone who needs it.

BlanketRun focuses on the difficult last mile of community winter-relief efforts: coordinating donations, understanding shelter needs, allocating shared inventory fairly, and keeping deliveries accountable.

The platform is built to help prevent a common operational failure: resources being claimed or sent based on stale information while another shelter is running short.

## The challenge

Community-led relief drives often coordinate across donation centers, shelters, and volunteers using disconnected spreadsheets and messages. That creates real operational risks:

- Two volunteers may attempt to claim the same available bundle.
- A shelter's needs may change after a delivery has been planned.
- Surplus at one location may be urgently needed somewhere else.
- Donation and delivery progress can be difficult for donors and coordinators to verify.

BlanketRun brings these workflows into one coordinated system.

## What it does

### 🧤 Donation management
- A public-facing donation submission experience.
- Structured donation records for administrative review.
- An administrative collection workflow designed to move verified donations into inventory.

### 📦 Inventory with integrity
- Tracks quantities across available, reserved, in-transit, and delivered states.
- Uses conditional writes, version checks, and transactional operations to protect shared inventory.
- Designed to prevent concurrent claims from allocating the same resources twice.

### 🏠 Shelter-aware allocation
- Models shelter requests and their fulfillment needs.
- Uses stock and consumption information to help identify urgent requirements.
- Supports changes in destination when shelter needs shift.

### 🚚 Delivery coordination
- Tracks delivery lifecycle and delivery references.
- Enforces volunteer ownership for delivery actions.
- Provides a public delivery-tracking experience.

### 🔄 Adaptive rerouting
- Supports full and partial rerouting workflows.
- Updates related reservation and shelter-request state transactionally.
- Helps coordinators respond when priorities change in the field.

## How the workflow fits together

```mermaid
flowchart TD
    A[Donor submits donation] --> B[Donation record created]
    B --> C[Administrative review]
    C --> D[Donation collected]
    D --> E[Inventory updated]
    E --> F[Shelter needs assessed]
    F --> G[Volunteer claims reservation]
    G --> H[Pickup and delivery]
    H --> I[Delivery completed]
    F --> J{Needs changed?}
    J -->|Yes| K[Evaluate reroute]
    K --> G
    J -->|No| G
```

## Engineering principles

BlanketRun is designed around correctness in a shared, changing inventory.

| Challenge | Engineering approach |
|---|---|
| Competing claims | Atomic reservation operations |
| Repeated requests | Idempotency controls |
| Stale updates | Version-based conditional writes |
| Delivery accountability | Volunteer ownership validation |
| Changing shelter needs | Transactional rerouting |
| Inventory consistency | DynamoDB transactions and explicit state transitions |

### Inventory invariant

The core quantity invariant is:

```text
Total Quantity = Available + Reserved + In Transit + Delivered
```

Every inventory movement should preserve this relationship. This makes it easier to reason about where each donated blanket is throughout the distribution lifecycle.

## Architecture

```mermaid
flowchart TB
    PEOPLE[Donors · Volunteers · Administrators]
    WEB[React web application]
    AUTH[Auth0]
    API[Amazon API Gateway]
    LAMBDA[AWS Lambda handlers]
    DB[(Amazon DynamoDB)]
    HOST[AWS Amplify Hosting]

    PEOPLE --> WEB
    HOST -. serves .-> WEB
    WEB --> AUTH
    WEB --> API
    API --> LAMBDA
    LAMBDA --> DB
```

### Technology

| Area | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, AWS Lambda |
| API | Amazon API Gateway |
| Database | Amazon DynamoDB |
| Authentication | Auth0 |
| Hosting | AWS Amplify |
| Testing | Vitest |

## Testing

The backend test suite has previously completed successfully with **229 passing tests across 27 test files**. Coverage includes core reservation, delivery, and rerouting behavior.

The donation-status handler also has dedicated tests.

**Deployment note:** local test success and deployed functionality are different things. The donation-status workflow has been implemented and tested locally; do not assume its dedicated Lambda and API route are live unless deployment has been independently verified.

## Project links

- **Website:** [Open the live BlanketRun application](https://main.d1zmzgnxh8byn1.amplifyapp.com)
- **Demo video:** [Add the recording URL](https://youtu.be/lRw7775fDSs?si=DyMwlsJtf8JNZI9h)
- **GitHub:** [View the source repository](https://github.com/Narayan-sudo/blanket-run)

---

<p align="center">
  <strong>BlanketRun</strong><br/>
  <em>Technology with a human purpose. Every blanket matters.</em>
</p>
