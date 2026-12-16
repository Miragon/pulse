/**
 * The Camunda 8 stack of the connector's Camunda 8 suite, which c8-cluster.test-support.ts starts:
 * a trimmed copy of the C8 adapter's (packages/connectors/c8/c8-adapter/test/support/
 * cluster-settings.json and keycloak-realm.json), since no package shares a Node test helper with
 * another: one login that seeds the world, one that reads it and one that writes it (#842 S5), the
 * grants of the reader and the writer as the adapter's. engines-config.test.ts holds every value here to the adapter's files, so a bump there
 * fails here until this copy follows.
 */

type Environment = Readonly<Record<string, string>>

/** The realm of the cluster's clients and the audience their tokens name. */
export const C8_REALM = "pulse"
export const C8_AUDIENCE = "camunda"

/** What the reader grants: the definitions, the instances and their tasks, as in the adapter's. */
const READ_GRANTS = "READ_PROCESS_DEFINITION,READ_PROCESS_INSTANCE,READ_USER_TASK"
/** What the writer grants besides: the instances' updates, which the retry of an incident needs. */
const WRITE_GRANTS =
  "READ_PROCESS_DEFINITION,READ_PROCESS_INSTANCE,UPDATE_PROCESS_INSTANCE,CANCEL_PROCESS_INSTANCE"

/** The authorization at `index`: `permissions` on every process definition for `id`. */
const GRANTS = (index: number, type: "USER" | "CLIENT", id: string, permissions: string) => {
  const prefix = `CAMUNDA_SECURITY_INITIALIZATION_AUTHORIZATIONS_${index}`
  return {
    [`${prefix}_OWNER_TYPE`]: type,
    [`${prefix}_OWNER_ID`]: id,
    [`${prefix}_RESOURCE_TYPE`]: "PROCESS_DEFINITION",
    [`${prefix}_RESOURCE_ID`]: "*",
    [`${prefix}_PERMISSIONS`]: permissions,
  }
}

const USER = (index: number, name: string): Environment => {
  const prefix = `CAMUNDA_SECURITY_INITIALIZATION_USERS_${index}`
  return {
    [`${prefix}_USERNAME`]: name,
    [`${prefix}_PASSWORD`]: `${name}-password`,
    [`${prefix}_NAME`]: name,
    [`${prefix}_EMAIL`]: `${name}@example.com`,
  }
}

const STORAGE: Readonly<Record<string, Environment>> = {
  h2: {
    CAMUNDA_DATA_SECONDARYSTORAGE_TYPE: "rdbms",
    CAMUNDA_DATA_SECONDARYSTORAGE_RDBMS_URL: "jdbc:h2:mem:pulse;DB_CLOSE_DELAY=-1;MODE=PostgreSQL",
    CAMUNDA_DATA_SECONDARYSTORAGE_RDBMS_USERNAME: "sa",
    CAMUNDA_DATA_SECONDARYSTORAGE_RDBMS_PASSWORD: "",
    CAMUNDA_DATA_SECONDARYSTORAGE_RDBMS_FLUSHINTERVAL: "PT0S",
  },
  elasticsearch: {
    CAMUNDA_DATA_SECONDARYSTORAGE_TYPE: "elasticsearch",
    CAMUNDA_DATA_SECONDARYSTORAGE_ELASTICSEARCH_URL: "http://elasticsearch:9200",
  },
}

/** The cluster's tenancy: single, or multi-tenancy, which the tenant laws read (#767, B7). */
const TENANCY: Readonly<Record<string, Environment>> = {
  single: {},
  multi: { CAMUNDA_SECURITY_MULTITENANCY_CHECKSENABLED: "true" },
}

const SECURITY: Readonly<Record<string, Environment>> = {
  none: {
    CAMUNDA_SECURITY_AUTHENTICATION_UNPROTECTEDAPI: "true",
    CAMUNDA_SECURITY_AUTHORIZATIONS_ENABLED: "false",
  },
  basic: {
    CAMUNDA_SECURITY_AUTHENTICATION_METHOD: "basic",
    CAMUNDA_SECURITY_AUTHENTICATION_UNPROTECTEDAPI: "false",
    CAMUNDA_SECURITY_AUTHORIZATIONS_ENABLED: "true",
    ...USER(0, "seed"),
    ...USER(1, "reader"),
    // The adapter's user without grants, at its index: the cluster binds the indices in a row.
    ...USER(2, "nobody"),
    ...USER(3, "writer"),
    CAMUNDA_SECURITY_INITIALIZATION_DEFAULTROLES_ADMIN_USERS_0: "seed",
    ...GRANTS(0, "USER", "reader", READ_GRANTS),
    ...GRANTS(1, "USER", "writer", WRITE_GRANTS),
  },
  oidc: {
    CAMUNDA_SECURITY_AUTHENTICATION_METHOD: "oidc",
    CAMUNDA_SECURITY_AUTHENTICATION_UNPROTECTEDAPI: "false",
    CAMUNDA_SECURITY_AUTHORIZATIONS_ENABLED: "true",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_ISSUERURI: `http://keycloak:8080/realms/${C8_REALM}`,
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_CLIENTID: "camunda-app",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_CLIENTSECRET: "camunda-app-secret",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_REDIRECTURI: "http://localhost:8080/sso-callback",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_USERNAMECLAIM: "preferred_username",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_CLIENTIDCLAIM: "client_id",
    CAMUNDA_SECURITY_AUTHENTICATION_OIDC_AUDIENCES: C8_AUDIENCE,
    CAMUNDA_SECURITY_INITIALIZATION_DEFAULTROLES_ADMIN_CLIENTS_0: "pulse-seed",
    ...GRANTS(0, "CLIENT", "pulse-reader", READ_GRANTS),
    // The adapter's client of short-lived tokens, at its index; it never signs in here.
    ...GRANTS(1, "CLIENT", "pulse-short", READ_GRANTS),
    ...GRANTS(2, "CLIENT", "pulse-writer", WRITE_GRANTS),
  },
}

/** A client of the realm with a service account whose tokens name the cluster's audience. */
const SERVICE_CLIENT = (name: string) => ({
  clientId: `pulse-${name}`,
  secret: `${name}-secret`,
  enabled: true,
  publicClient: false,
  standardFlowEnabled: false,
  serviceAccountsEnabled: true,
  protocolMappers: [
    {
      name: "aud",
      protocol: "openid-connect",
      protocolMapper: "oidc-audience-mapper",
      config: { "included.custom.audience": C8_AUDIENCE, "access.token.claim": "true" },
    },
  ],
})

/** The realm: the cluster's own client and the clients that seed, read and write the world. */
const KEYCLOAK_REALM = {
  realm: C8_REALM,
  enabled: true,
  sslRequired: "none",
  accessTokenLifespan: 300,
  clients: [
    {
      clientId: "camunda-app",
      secret: "camunda-app-secret",
      enabled: true,
      publicClient: false,
      standardFlowEnabled: true,
      serviceAccountsEnabled: false,
      redirectUris: ["*"],
    },
    SERVICE_CLIENT("seed"),
    SERVICE_CLIENT("reader"),
    SERVICE_CLIENT("writer"),
  ],
}

/**
 * The stack in the shape of the adapter's cluster-settings.json (its images but the cluster's,
 * which `PULSE_ENGINE_IMAGE` names, and each container's environment), with the realm.
 */
export const C8_STACK = {
  images: {
    keycloak: "quay.io/keycloak/keycloak:26.8.2",
    elasticsearch: "docker.elastic.co/elasticsearch/elasticsearch:9.5.5",
  },
  camunda: { SPRING_PROFILES_ACTIVE: "broker,consolidated-auth,security" },
  keycloak: {
    KC_BOOTSTRAP_ADMIN_USERNAME: "admin",
    KC_BOOTSTRAP_ADMIN_PASSWORD: "admin",
    KC_HOSTNAME: "http://keycloak:8080",
  },
  elasticsearch: {
    "discovery.type": "single-node",
    "xpack.security.enabled": "false",
    "cluster.routing.allocation.disk.threshold_enabled": "false",
    ES_JAVA_OPTS: "-Xms1g -Xmx1g",
  },
  storage: STORAGE,
  tenancy: TENANCY,
  security: SECURITY,
  realm: KEYCLOAK_REALM,
}
