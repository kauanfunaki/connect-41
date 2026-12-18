import { BulkActionBar, Button } from 'connect-41';

export function Default() {
  return (
    <div className="relative h-40">
      <BulkActionBar count={3} onClear={() => {}}>
        <Button size="sm">Alterar situação</Button>
        <Button size="sm" variant="danger">Excluir</Button>
      </BulkActionBar>
    </div>
  );
}
