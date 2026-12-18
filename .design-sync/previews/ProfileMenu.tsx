import { ProfileMenu } from 'connect-41';

export function Default() {
  return (
    <div className="flex justify-end p-4">
      <ProfileMenu
        name="Ana Souza"
        roleLabel="Administradora"
        photoUrl={null}
        tenants={[{ id: 't1', name: 'Escritório Exemplo', logoUrl: null }]}
        currentTenantId="t1"
        sectors={[
          { code: 'fiscal', label: 'Fiscal', color: 'var(--color-sector-fiscal)' },
          { code: 'contabil', label: 'Contábil', color: 'var(--color-sector-contabil)' },
        ]}
        activeSector="fiscal"
        onTrocar={() => {}}
      />
    </div>
  );
}
