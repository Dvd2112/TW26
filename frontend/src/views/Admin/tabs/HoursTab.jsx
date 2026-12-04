import { useState, useEffect, useCallback } from 'react';
import { Card, Button, Select, Tag, Statistic, message } from 'antd';
import axios from 'axios';
import styles from '../../../styles/Admin.module.css';
import { ACTIVITY_TYPE_LABELS } from '../shared/constants';
import { filterRows } from '../shared/utils';
import SearchInput from '../shared/SearchInput';
import ResponsiveTable from '../shared/ResponsiveTable';

const API = '/TW26/backend/api/admin/attendance-hours.php';

const fmtHours = (h) => `${String(h).replace('.', ',')}h`;

/**
 * Dar carga horária: escolhe a atividade, vê os inscritos, marca quem recebe.
 * Sempre 4h, sem digitar.
 */
export default function HoursTab() {
  const [activities, setActivities] = useState([]);
  const [activityId, setActivityId] = useState(null);
  const [enrolled, setEnrolled] = useState([]);
  const [hours, setHours] = useState(null);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios.get('/TW26/backend/api/admin/attendance.php')
      .then((res) => setActivities(res.data.activities ?? []))
      .catch((err) => message.error(err.response?.data?.message ?? 'Erro ao carregar atividades.'));
  }, []);

  const load = useCallback((id) => {
    if (!id) return;
    setLoading(true);
    axios.get(API, { params: { activity_id: id } })
      .then((res) => {
        setEnrolled(res.data.enrolled ?? []);
        setHours(res.data.hours ?? null);
      })
      .catch((err) => message.error(err.response?.data?.message ?? 'Erro ao carregar inscritos.'))
      .finally(() => setLoading(false));
  }, []);

  const onChangeActivity = (id) => {
    setActivityId(id);
    setSelected([]);
    setSearch('');
    setEnrolled([]);
    setHours(null);
    load(id);
  };

  const give = async (userIds) => {
    setSaving(true);
    try {
      const res = await axios.post(API, { activity_id: activityId, user_ids: userIds });
      message.success(res.data.message);
      setSelected([]);
      load(activityId);
    } catch (err) {
      message.error(err.response?.data?.message ?? 'Erro ao conceder horas.');
    } finally {
      setSaving(false);
    }
  };

  const purple = { background: '#8A00C4', borderColor: '#8A00C4' };
  // Quem já tem presença já recebe as horas da atividade no certificado: só falta quem não tem.
  const pending = enrolled.filter((e) => !e.attended);

  return (
    <Card title="Dar carga horária">
      <p className={styles.muted}>
        Escolha a atividade e marque quem recebe 4h. Quem já tem
        presença já recebe as horas da atividade no certificado; use isto para quem
        estava no local e não foi credenciado.
      </p>

      <Select
        placeholder="Escolha a atividade"
        value={activityId}
        onChange={onChangeActivity}
        showSearch
        optionFilterProp="label"
        style={{ width: '100%', maxWidth: 520, marginBottom: 16 }}
        options={activities.map((a) => ({
          value: a.id,
          label: `${a.title} (${ACTIVITY_TYPE_LABELS[a.type] ?? a.type})`,
        }))}
      />

      {activityId && (
        <>
          <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0 16px' }}>
            <Statistic title="Carga horária" value={hours !== null ? fmtHours(hours) : '—'}
              valueStyle={{ color: '#8A00C4', fontWeight: 800 }} />
            <Statistic title="Inscritos" value={enrolled.length} />
            <SearchInput value={search} onChange={setSearch} placeholder="Buscar nome, e-mail..." width={240} />
            <Button type="primary" style={purple} loading={saving}
              disabled={hours === null || selected.length === 0}
              onClick={() => give(selected)}>
              Dar horas ({selected.length})
            </Button>
            <Button loading={saving} disabled={hours === null || pending.length === 0}
              onClick={() => give(pending.map((e) => e.user_id))}>
              Dar a todos sem presença ({pending.length})
            </Button>
          </div>

          <ResponsiveTable
            rowKey="user_id"
            loading={loading}
            size="small"
            pagination={{ pageSize: 15 }}
            dataSource={filterRows(enrolled, search, (e) => [e.name, e.email].join(' '))}
            locale={{ emptyText: 'Nenhum inscrito nesta atividade.' }}
            rowSelection={{
              selectedRowKeys: selected,
              onChange: setSelected,
              getCheckboxProps: (r) => ({ disabled: hours === null || r.attended }),
            }}
            columns={[
              { title: 'Nome', dataIndex: 'name' },
              { title: 'E-mail', dataIndex: 'email' },
              {
                title: 'Presença', dataIndex: 'attended',
                render: (v) => (v ? <Tag color="green">Presente — já conta</Tag> : <Tag>Sem presença</Tag>),
              },
              {
                title: 'Horas', dataIndex: 'hours_override',
                render: (v) => (v !== null ? <Tag color="purple">{fmtHours(v)}</Tag> : '—'),
              },
            ]}
          />
        </>
      )}
    </Card>
  );
}
