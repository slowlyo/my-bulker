package model

import "testing"

// TestPaginationDefaults 验证分页缺省值与上限限制。
func TestPaginationDefaults(t *testing.T) {
	pagination := Pagination{}
	pagination.ValidateAndSetDefaults()
	if pagination.Page != 1 || pagination.PageSize != 10 {
		t.Fatalf("unexpected defaults: %+v", pagination)
	}
	if pagination.GetOffset() != 0 || pagination.GetLimit() != 10 {
		t.Fatalf("unexpected offset/limit: %+v", pagination)
	}

	large := Pagination{Page: 3, PageSize: 500}
	large.ValidateAndSetDefaults()
	if large.Page != 3 || large.PageSize != 100 {
		t.Fatalf("expected page size capped to 100: %+v", large)
	}
	if large.GetOffset() != 200 {
		t.Fatalf("unexpected offset: %d", large.GetOffset())
	}
}

// TestSortingDefaults 验证排序字段与方向的默认值。
func TestSortingDefaults(t *testing.T) {
	sorting := Sorting{}
	sorting.ValidateAndSetDefaults()
	if sorting.GetSortClause() != "updated_at desc" {
		t.Fatalf("unexpected default sort clause: %q", sorting.GetSortClause())
	}

	invalid := Sorting{SortField: "name", SortOrder: "sideways"}
	invalid.ValidateAndSetDefaults()
	if invalid.GetSortClause() != "name desc" {
		t.Fatalf("unexpected invalid-order sort clause: %q", invalid.GetSortClause())
	}

	asc := Sorting{SortField: "created_at", SortOrder: "asc"}
	asc.ValidateAndSetDefaults()
	if asc.GetSortClause() != "created_at asc" {
		t.Fatalf("unexpected asc sort clause: %q", asc.GetSortClause())
	}
}
